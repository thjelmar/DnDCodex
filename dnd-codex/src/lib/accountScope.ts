import { db } from '../db/db'
import type { MyMap, MyMapImage } from '../db/types'
import { loadSyncedCampaigns, removeSyncedCampaign } from './syncQueue'
import { SYNC_TABLES } from './syncKinds'

// ---------------------------------------------------------------------------
// Account isolation.
//
// IndexedDB is per-browser-origin, NOT per-account: without this, account A's
// local campaigns would still be present after A signs out and B signs in, and
// bootstrap() would even back them up into B's cloud. The cloud itself is
// RLS-isolated, so this is purely about the local cache.
//
// The model: the local Dexie DB is a CACHE of the signed-in account's cloud.
//  - Anonymous → first sign-in: no wipe (the anonymous data is adopted).
//  - Same account returning: no wipe (resume the cache).
//  - A DIFFERENT account signs in: full wipe, then bootstrap re-pulls fresh.
//  - Sign-out: evict only campaigns confirmed in the cloud (see below), so a
//    genuinely un-synced local campaign is never silently destroyed.
// ---------------------------------------------------------------------------

const LAST_USER_KEY = 'codex.lastUserId'

// Campaign-scoped data tables (everything keyed by `campaignId`), minus the
// `campaigns` table itself which is keyed by `id` and handled separately. Taken from
// the sync list, so a new synced table is also cleared on Sign out (T-296).
const CHILD_TABLES = SYNC_TABLES.filter((t) => t !== 'campaigns')

/** The last account to be active on this browser, or null if never signed in. */
export function getLastUserId(): string | null {
  try {
    return localStorage.getItem(LAST_USER_KEY)
  } catch {
    return null
  }
}

/** Remember the active account (persisted so a switch is detectable next load). */
export function setLastUserId(id: string | null): void {
  try {
    if (id) localStorage.setItem(LAST_USER_KEY, id)
    else localStorage.removeItem(LAST_USER_KEY)
  } catch {
    // localStorage may be unavailable (private mode) — isolation degrades to
    // "no memory of the last account", which is safe: we simply never wipe.
  }
}

/** Whether signing in as `userId` means a different account is taking over. */
export function isAccountSwitch(userId: string): boolean {
  const last = getLastUserId()
  return last !== null && last !== userId
}

// ---------------------------------------------------------------------------
// Who a saved map (My maps) belongs to (T-239).
//
// `ownerId` is the account, or null for one made while signed out. Maps saved before owners
// were recorded have no `ownerId` and belong to the last account used in this browser.
// ---------------------------------------------------------------------------

export function myMapOwner(map: Pick<MyMap, 'ownerId'>): string | null {
  return map.ownerId !== undefined ? map.ownerId : getLastUserId()
}

/** A map is shown, sent and backed up only for its owner; ownerless ones for anyone. */
export function canSeeMyMap(map: Pick<MyMap, 'ownerId'>, userId: string | null): boolean {
  const owner = myMapOwner(map)
  return owner === null || owner === userId
}

/** Whether the account is known to hold this entry as it is now, and this device's image. */
function isMyMapInCloud(map: MyMap, image: MyMapImage | undefined): boolean {
  const owner = myMapOwner(map)
  return owner !== null && map.cloudAt === map.updatedAt && (!image || image.uploadedFor === owner)
}

/**
 * On Sign out: remove the account's maps from this browser, but only those confirmed in the
 * cloud. Anything that exists only here stays (hidden until its owner signs in again).
 */
export async function evictCloudMyMaps(userId: string): Promise<void> {
  await db.transaction('rw', [db.myMaps, db.myMapImages, db.pendingGlobal, db.globalSyncState], async () => {
    const pending = new Set((await db.pendingGlobal.filter((p) => p.table === 'myMaps').toArray()).map((p) => p.recordId))
    let evicted = 0
    for (const map of await db.myMaps.toArray()) {
      if (myMapOwner(map) !== userId || pending.has(map.id)) continue
      if (!isMyMapInCloud(map, await db.myMapImages.get(map.id))) continue
      await db.myMaps.delete(map.id)
      await db.myMapImages.delete(map.id)
      evicted++
    }
    // The pull cursor only moves forward: rewind it so the next sign-in fetches them again.
    if (evicted) await db.globalSyncState.update(userId, { pullCursor: '1970-01-01T00:00:00Z' })
  })
}

/**
 * Full wipe of the local cache — every data table plus the local-only sync
 * bookkeeping. Used when a different account signs in. The cloud is untouched,
 * so the incoming account's bootstrap re-pulls its own data.
 *
 * The one exception: saved maps that may exist only on this device are kept, marked with
 * their owner so the incoming account never sees or sends them (T-239).
 */
export async function clearAllLocalData(): Promise<void> {
  await db.transaction('rw', db.tables, async () => {
    const images = new Map((await db.myMapImages.toArray()).map((i) => [i.id, i]))
    const keep = (await db.myMaps.toArray())
      .map((m) => ({ ...m, ownerId: myMapOwner(m) }))
      .filter((m) => !isMyMapInCloud(m, images.get(m.id)))
    for (const t of db.tables) await t.clear()
    await db.myMaps.bulkPut(keep)
    await db.myMapImages.bulkPut(keep.flatMap((m) => images.get(m.id) ?? []))
  })
  // Reset the in-memory "which campaigns are synced" set (now empty).
  await loadSyncedCampaigns()
}

/**
 * Evict the cached copy of campaigns that are safely in the cloud — those with
 * a sync-state row and no un-pushed edits in the outbox. Campaigns that are
 * opted out of sync, created offline, or mid-push are KEPT, so local-only work
 * is never silently lost. Used on sign-out.
 */
export async function clearSyncedCache(): Promise<void> {
  const states = await db.syncState.toArray()
  const evict: string[] = []
  for (const st of states) {
    const pendingCount = await db.pending.where('campaignId').equals(st.campaignId).count()
    if (pendingCount === 0) evict.push(st.campaignId)
  }
  if (evict.length === 0) return

  await db.transaction('rw', db.tables, async () => {
    for (const id of evict) {
      await db.campaigns.delete(id)
      await db.syncState.delete(id)
    }
    for (const table of CHILD_TABLES) {
      await db.table(table).where('campaignId').anyOf(evict).delete()
    }
  })
  for (const id of evict) removeSyncedCampaign(id)
}

// ---------------------------------------------------------------------------
// Chosen vs. lost sign-out (T-178).
//
// Supabase also signs a user out when it can't refresh an idle session. That
// is not the user leaving: evicting their campaigns then made the campaign page
// say "That campaign doesn't exist" until they signed in again. So the cache is
// evicted only when the user chose Sign out on this tab. A lost session keeps
// the cache; the next sign-in by a different account still wipes it
// (isAccountSwitch), so isolation between accounts is unchanged.
// ---------------------------------------------------------------------------

const CHOSEN_SIGN_OUT_WINDOW_MS = 30_000
let chosenSignOutAt = 0

/** Call right before the user's own Sign out. */
export function markChosenSignOut(): void {
  chosenSignOutAt = Date.now()
}

/** Whether the sign-out now being handled is one the user chose (consumes the mark). */
export function takeChosenSignOut(): boolean {
  const chosen = chosenSignOutAt > 0 && Date.now() - chosenSignOutAt < CHOSEN_SIGN_OUT_WINDOW_MS
  chosenSignOutAt = 0
  return chosen
}
