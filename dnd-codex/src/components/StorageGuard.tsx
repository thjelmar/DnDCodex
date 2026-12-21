import { useEffect, useRef, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { useLocation } from 'react-router-dom'
import { db } from '../db/db'
import { Icon } from './Icon'
import { isDemo } from '../lib/demo'
import { useAuth } from '../auth/AuthProvider'
import { downloadBackup } from '../lib/backupExport'
import { canSeeMyMap } from '../lib/accountScope'
import { backupWarning } from '../lib/backupWarning'
import {
  markReminderDismissed,
  noteLocalData,
  readReminderMemory,
  requestPersist,
  shouldShowBackupReminder,
  type PersistState,
} from '../lib/storagePersist'

// Security H6 (T-158). Mounted once in App, inside the main pane:
//  - asks the browser for persistent storage on startup, and once more when the
//    first campaign appears (Chrome weighs engagement, so a later ask can succeed);
//  - shows a dismissable "back up your data" card on the hub pages when the rule in
//    lib/storagePersist.ts says so.
// The demo runs on a throwaway database, so it skips both. Nothing here touches Supabase.

/** Hub pages where the card may show. Busy pages (run mode, battle maps, editors) never get it. */
const REMINDER_PATHS = [/^\/$/, /^\/campaigns$/, /^\/campaign\/[^/]+$/, /^\/player\/[^/]+$/]
/** Hub pages whose content column is wider (campaign Overview, player home: 1180px), so the card matches it. */
const WIDE_PATHS = [/^\/campaign\/[^/]+$/, /^\/player\/[^/]+$/]

/** Campaigns that live only in this browser: those with no per-campaign sync row. */
async function countLocalOnlyCampaigns(): Promise<number> {
  const [ids, synced] = await Promise.all([db.campaigns.toCollection().primaryKeys(), db.syncState.toCollection().primaryKeys()])
  const syncedSet = new Set(synced)
  return ids.filter((id) => !syncedSet.has(id)).length
}

/** One startup ask per page load, shared across remounts (React StrictMode mounts twice in dev). */
let startupAsk: Promise<PersistState> | null = null

export function StorageGuard() {
  const { user } = useAuth()
  const userId = user?.id ?? null
  const demo = isDemo()
  const { pathname } = useLocation()
  const [persist, setPersist] = useState<PersistState | null>(null)
  const [hidden, setHidden] = useState(false)
  const [busy, setBusy] = useState(false)
  const [missing, setMissing] = useState(0)
  const retried = useRef(false)

  const campaigns = useLiveQuery(() => (demo ? 0 : db.campaigns.count()), [demo])
  // Saved maps of an account that isn't signed in (or whose sign-in has expired) can't go in the backup.
  const hiddenMaps = useLiveQuery(() => (demo ? 0 : db.myMaps.filter((m) => !canSeeMyMap(m, userId)).count()), [demo, userId]) ?? 0
  const localOnly = useLiveQuery(() => (demo ? 0 : countLocalOnlyCampaigns()), [demo])

  // First run (and every load): ask for persistence. requestPersist never throws.
  useEffect(() => {
    if (demo) return
    let live = true
    startupAsk ??= requestPersist()
    void startupAsk.then((s) => {
      if (live) setPersist(s)
    })
    return () => {
      live = false
    }
  }, [demo])

  // The first campaign exists: ask once more if the first ask didn't stick.
  useEffect(() => {
    if (demo || retried.current || persist !== 'not-persisted' || !campaigns) return
    retried.current = true
    void requestPersist().then(setPersist)
  }, [demo, persist, campaigns])

  // Start the "never backed up" clock the first time this browser holds a local-only campaign.
  useEffect(() => {
    if (localOnly && localOnly > 0) noteLocalData()
  }, [localOnly])

  if (demo || hidden || persist === null || localOnly === undefined) return null
  if (!REMINDER_PATHS.some((re) => re.test(pathname))) return null
  if (!shouldShowBackupReminder({ ...readReminderMemory(), persist, localOnlyCampaigns: localOnly, now: Date.now() })) {
    return null
  }

  async function backUpNow() {
    setBusy(true)
    try {
      const gone = await downloadBackup(userId)
      // Say what the file leaves out instead of closing the card as if it were complete.
      if (gone > 0 || hiddenMaps > 0) setMissing(gone)
      else setHidden(true)
    } finally {
      setBusy(false)
    }
  }

  function notNow() {
    markReminderDismissed()
    setHidden(true)
  }

  const atRisk = persist !== 'persisted'
  const warning = backupWarning(hiddenMaps, missing)
  return (
    <div className={`content backup-reminder-wrap${WIDE_PATHS.some((re) => re.test(pathname)) ? ' wide' : ''}`}>
      <div className="backup-reminder" role="status" data-testid="backup-reminder">
        <Icon name="download" size={18} style={{ flexShrink: 0, marginTop: 2 }} />
        <div className="backup-reminder-body">
          <strong>Back up your campaigns</strong>
          <span className="muted">
            {atRisk
              ? 'Your campaigns are saved only in this browser, and the browser can clear them (Safari does after 7 days without a visit). Download a backup file to keep them safe.'
              : 'It has been a while since your last backup. Your campaigns are saved only in this browser, so download a fresh backup file.'}
          </span>
          {warning && (
            <span role="alert" data-testid="backup-reminder-warning" style={{ color: 'var(--danger)', fontSize: 13 }}>
              {warning}
            </span>
          )}
          <div className="row wrap" style={{ gap: 8, marginTop: 8 }}>
            <button className="btn primary small" onClick={backUpNow} disabled={busy}>
              {busy ? 'Preparing…' : 'Back up now'}
            </button>
            <a className="btn small" href="#/backup">
              Learn more
            </a>
            <button className="btn ghost small" onClick={notNow}>
              Not now
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
