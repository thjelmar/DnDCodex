// Storage persistence and the "back up your data" reminder (Security H6, T-158).
//
// Browsers can evict IndexedDB and localStorage when storage is "best effort".
// Safari goes further: it deletes all script-writable storage for a site that the
// user hasn't visited in 7 days, unless the site runs as a Home Screen app. Asking
// for persistent storage (`navigator.storage.persist()`) protects against eviction
// under storage pressure where the browser grants it, but nothing protects against
// Safari's 7-day rule except a backup file. So the app does two things:
//   1. asks for persistence on startup and again once the first campaign exists, and
//   2. reminds signed-out users with local-only campaigns to download a backup.
//
// Everything here is pure or takes its browser APIs as arguments, so the rules are
// unit-tested in e2e/storage-persist.spec.ts without a browser. Nothing here throws.

export type PersistState = 'persisted' | 'not-persisted' | 'unsupported'

/** The slice of `navigator.storage` this module uses. */
export interface PersistApi {
  persisted?: () => Promise<boolean>
  persist?: () => Promise<boolean>
}

/** The slice of `localStorage` this module uses. */
export interface KeyValueStore {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
}

/** When the user last downloaded a JSON backup from this browser (epoch ms). */
export const LAST_EXPORT_KEY = 'codex.backup.lastExportAt'
/** When the user last dismissed the backup reminder (epoch ms). */
export const REMINDER_DISMISSED_KEY = 'codex.backup.reminderDismissedAt'
/** When this browser first held a local-only campaign (epoch ms): the clock for "never exported". */
export const FIRST_LOCAL_DATA_KEY = 'codex.backup.firstLocalDataAt'

const DAY_MS = 24 * 60 * 60 * 1000

/**
 * Show the reminder when the newest backup is older than this. 14 days: twice
 * Safari's 7-day eviction window, often enough that a lost browser costs at most
 * a couple of sessions of notes (most groups play weekly), and rare enough not to nag.
 */
export const BACKUP_REMINDER_DAYS = 14
/** After "Not now", stay quiet this long before showing the reminder again. */
export const REMINDER_SNOOZE_DAYS = 7
/**
 * When storage is persisted and the user has never exported, wait this long after
 * the first local campaign before the first reminder, so a brand-new user isn't
 * greeted by it. Unpersisted storage gets no grace period: it can vanish in 7 days.
 */
export const FIRST_REMINDER_GRACE_DAYS = BACKUP_REMINDER_DAYS

/** The browser's storage manager, or undefined where there is none (old browsers, tests). */
export function browserPersistApi(): PersistApi | undefined {
  try {
    return typeof navigator !== 'undefined' ? (navigator.storage as PersistApi | undefined) : undefined
  } catch {
    return undefined
  }
}

function supported(api: PersistApi | undefined): api is Required<PersistApi> {
  return !!api && typeof api.persisted === 'function' && typeof api.persist === 'function'
}

/** Whether this site's storage is persisted, without asking the browser for anything. */
export async function getPersistState(api: PersistApi | undefined = browserPersistApi()): Promise<PersistState> {
  if (!supported(api)) return 'unsupported'
  try {
    return (await api.persisted()) ? 'persisted' : 'not-persisted'
  } catch {
    return 'unsupported'
  }
}

/**
 * Asks the browser to make this site's storage persistent. Returns the resulting
 * state. Skips the request when storage is already persisted. Chrome and Edge
 * decide silently from site engagement (a bookmark or an installed app helps);
 * Firefox asks the user once; Safari grants it to Home Screen apps.
 */
export async function requestPersist(api: PersistApi | undefined = browserPersistApi()): Promise<PersistState> {
  if (!supported(api)) return 'unsupported'
  try {
    if (await api.persisted()) return 'persisted'
    return (await api.persist()) ? 'persisted' : 'not-persisted'
  } catch {
    return 'unsupported'
  }
}

// ---- reminder state (localStorage) ------------------------------------------

function browserStore(): KeyValueStore | undefined {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : undefined
  } catch {
    return undefined
  }
}

function readMs(key: string, store: KeyValueStore | undefined): number | null {
  try {
    const raw = store?.getItem(key)
    if (!raw) return null
    const n = Number(raw)
    return Number.isFinite(n) && n > 0 ? n : null
  } catch {
    return null
  }
}

function writeMs(key: string, ms: number, store: KeyValueStore | undefined): void {
  try {
    store?.setItem(key, String(ms))
  } catch {
    /* storage blocked: the reminder just can't remember this */
  }
}

export interface ReminderMemory {
  lastExportAt: number | null
  dismissedAt: number | null
  firstLocalDataAt: number | null
}

export function readReminderMemory(store: KeyValueStore | undefined = browserStore()): ReminderMemory {
  return {
    lastExportAt: readMs(LAST_EXPORT_KEY, store),
    dismissedAt: readMs(REMINDER_DISMISSED_KEY, store),
    firstLocalDataAt: readMs(FIRST_LOCAL_DATA_KEY, store),
  }
}

/** Call after a JSON backup downloads. */
export function markExported(now = Date.now(), store: KeyValueStore | undefined = browserStore()): void {
  writeMs(LAST_EXPORT_KEY, now, store)
}

/** Call when the user dismisses the reminder ("Not now"). */
export function markReminderDismissed(now = Date.now(), store: KeyValueStore | undefined = browserStore()): void {
  writeMs(REMINDER_DISMISSED_KEY, now, store)
}

/** Records the first time this browser held a local-only campaign. Keeps the earliest value. */
export function noteLocalData(now = Date.now(), store: KeyValueStore | undefined = browserStore()): void {
  if (readMs(FIRST_LOCAL_DATA_KEY, store) === null) writeMs(FIRST_LOCAL_DATA_KEY, now, store)
}

// ---- the reminder rule ------------------------------------------------------

export interface ReminderInput extends ReminderMemory {
  persist: PersistState
  /** Campaigns stored only in this browser (not synced to an account). */
  localOnlyCampaigns: number
  now: number
}

/**
 * Whether to show the "back up your data" reminder.
 *
 * - Never with no local-only campaigns: there's nothing that only this browser holds.
 * - Never within REMINDER_SNOOZE_DAYS of the user dismissing it.
 * - Storage not persisted (denied or unsupported): show until there's a backup no
 *   older than BACKUP_REMINDER_DAYS.
 * - Storage persisted: show once the newest backup is older than BACKUP_REMINDER_DAYS,
 *   or, with no backup yet, FIRST_REMINDER_GRACE_DAYS after the first local campaign.
 */
export function shouldShowBackupReminder(input: ReminderInput): boolean {
  const { persist, localOnlyCampaigns, lastExportAt, dismissedAt, firstLocalDataAt, now } = input
  if (localOnlyCampaigns <= 0) return false
  if (dismissedAt !== null && now - dismissedAt < REMINDER_SNOOZE_DAYS * DAY_MS) return false
  if (lastExportAt !== null) return now - lastExportAt >= BACKUP_REMINDER_DAYS * DAY_MS
  if (persist !== 'persisted') return true
  const since = firstLocalDataAt ?? now
  return now - since >= FIRST_REMINDER_GRACE_DAYS * DAY_MS
}

/** Plain-language copy for the Backup page's status line. */
export function persistStatusText(state: PersistState): { label: string; detail: string } {
  switch (state) {
    case 'persisted':
      return {
        label: 'Protected storage is on',
        detail:
          'Your browser has agreed not to clear this site’s data to free up space. You can still lose it if you clear your browser data or lose this device, so keep a backup.',
      }
    case 'not-persisted':
      return {
        label: 'Protected storage is off',
        detail:
          'Your browser may clear this site’s data when space runs low. Safari also clears it after 7 days without a visit unless you add the app to your Home Screen. Download a backup regularly, or sign in to sync your campaigns.',
      }
    default:
      return {
        label: 'Protected storage isn’t available',
        detail:
          'This browser can’t promise to keep this site’s data. Download a backup regularly, or sign in to sync your campaigns.',
      }
  }
}
