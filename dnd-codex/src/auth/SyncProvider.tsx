import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db/db'
import { useAuth } from './AuthProvider'
import {
  bootstrap,
  enableSync,
  teardown,
  setActiveUser,
  syncAll,
  repairSyncedCampaigns,
  getSyncStatus,
  onSyncStatus,
  type SyncStatus,
} from '../lib/sync'
import { reconcileMemberships } from '../lib/membership'
import { bootstrapGlobal, teardownGlobal, syncGlobal, repairGlobalSync } from '../lib/globalSync'
import { syncMyMapImages } from '../lib/myMaps'
import { isDemo } from '../lib/demo'
import { logSyncError } from '../lib/errorLog'
import { loadSyncedCampaigns } from '../lib/syncQueue'
import {
  clearAllLocalData,
  clearSyncedCache,
  evictCloudMyMaps,
  isAccountSwitch,
  takeChosenSignOut,
  setLastUserId,
} from '../lib/accountScope'

interface SyncContextValue {
  status: SyncStatus
  /**
   * Force a full re-pull of every synced campaign from the cloud (self-heal for
   * records the forward-only cursor can't recover). Resolves to the number of
   * campaigns re-synced; 0 when signed out or nothing is synced.
   */
  repair: () => Promise<number>
}

const SyncContext = createContext<SyncContextValue>({ status: getSyncStatus(), repair: async () => 0 })

export function useSync(): SyncContextValue {
  return useContext(SyncContext)
}

/** Shown instead of the app until the previous account's data is gone from this browser. */
function AccountSwitchGate({ failed, onRetry, onSignOut }: { failed: boolean; onRetry: () => void; onSignOut: () => void }) {
  if (!failed) return <div className="content" role="status">Setting up this account…</div>
  return (
    <div className="content" data-testid="account-switch-failed">
      <div className="empty" role="alert">
        <h2>This account can't open yet</h2>
        <p>
          Data from the account last used in this browser couldn't be cleared, so it's kept hidden and nothing is
          synced. Try again. If it keeps failing, close other tabs of this site, or sign out.
        </p>
        <button className="btn primary" onClick={onRetry}>Try again</button>{' '}
        <button className="btn" onClick={onSignOut}>Sign out</button>
      </div>
    </div>
  )
}

/**
 * Wires the sync engine to auth: bootstraps on sign-in (pull owned campaigns +
 * back up local ones), auto-enables sync for campaigns created later, and
 * periodically flushes while the tab is active. A no-op when the backend isn't
 * configured or nobody is signed in — the app stays fully local-first.
 */
export function SyncProvider({ children }: { children: ReactNode }) {
  const { user, signOut } = useAuth()
  const [status, setStatus] = useState<SyncStatus>(getSyncStatus())
  const bootstrapped = useRef(false)
  const enabling = useRef<Set<string>>(new Set())

  // Seed the "which campaigns are synced" set from persisted state once, so
  // edits made before auth resolves (or offline) are still captured.
  useEffect(() => {
    loadSyncedCampaigns()
  }, [])

  // Mirror the engine's status into React state for the indicator.
  useEffect(() => onSyncStatus(setStatus), [])

  // Bootstrap on sign-in; tear down on sign-out. Enforce account isolation: the
  // local DB is a cache of the signed-in account, so a DIFFERENT account signing
  // in wipes it (bootstrap re-pulls fresh), and a real sign-out drops the
  // cloud-backed cache while keeping any un-synced local work.
  // In the demo, the Supabase session may still be present in shared localStorage,
  // but the demo must NEVER touch the real account — treat it as signed-out so no
  // sync ever bootstraps or pushes the throwaway demo data to the cloud.
  const userId = isDemo() ? null : (user?.id ?? null)
  const prevUserId = useRef<string | null>(null)

  // T-199: while another account's cache is still here, fail closed. The app is not rendered
  // (so nothing shows or uploads that data) and nothing syncs until the wipe has succeeded.
  const [cleared, setCleared] = useState<string | null>(null)
  const [wipeFailed, setWipeFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const blocked = !!userId && cleared !== userId && isAccountSwitch(userId)

  useEffect(() => {
    const prev = prevUserId.current
    prevUserId.current = userId

    if (!userId) {
      bootstrapped.current = false
      setActiveUser(null)
      teardown()
      teardownGlobal()
      // Only when the user chose Sign out (was signed in), never on the initial
      // pre-auth mount where userId starts null, and never when Supabase lost the
      // session on its own (an idle tab whose refresh failed): T-178.
      if (prev && takeChosenSignOut()) {
        clearSyncedCache().catch(() => {})
        evictCloudMyMaps(prev).catch(() => {}) // saved maps that are safely in the cloud (T-239)
      }
      return
    }

    bootstrapped.current = false
    let cancelled = false
    setWipeFailed(false)
    ;(async () => {
      if (isAccountSwitch(userId)) {
        setActiveUser(null)
        teardown()
        teardownGlobal()
        try {
          await clearAllLocalData()
        } catch (e) {
          logSyncError(`account switch: could not clear the previous account's data: ${e instanceof Error ? e.message : String(e)}`)
          if (!cancelled) setWipeFailed(true)
          return
        }
        if (cancelled) return
      }
      setLastUserId(userId)
      setCleared(userId)
      setActiveUser(userId)
      await bootstrap(userId)
      // After the pull, so campaigns new to this device are checked too.
      if (!cancelled) await reconcileMemberships(userId).catch(() => {})
      await bootstrapGlobal(userId).catch(() => {})
      void syncMyMapImages(userId) // My maps (T-231): fetch and send map images in the background
      if (!cancelled) bootstrapped.current = true
    })()
    return () => {
      cancelled = true
    }
  }, [userId, attempt])

  // Auto-enable sync for any campaign that appears after bootstrap (e.g. a new
  // campaign the user just created while signed in).
  const campaignIds = useLiveQuery(
    () => db.campaigns.toArray().then((cs) => cs.map((c) => ({ id: c.id, name: c.name }))),
    [],
  )
  useEffect(() => {
    if (!userId || !campaignIds) return
    let cancelled = false
    ;(async () => {
      if (!bootstrapped.current) return
      for (const c of campaignIds) {
        if (cancelled) break
        if (enabling.current.has(c.id)) continue
        if (await db.syncState.get(c.id)) continue
        if (await db.syncOptOut.get(c.id)) continue // user kept this one local
        enabling.current.add(c.id)
        try {
          await enableSync(c, userId)
        } finally {
          enabling.current.delete(c.id)
        }
      }
    })()
    return () => {
      cancelled = true
    }
  }, [userId, campaignIds])

  // Flush when the tab regains focus / comes back online, plus a gentle poll.
  useEffect(() => {
    if (!userId || blocked) return
    const flush = () => {
      syncAll(userId).catch(() => {})
      reconcileMemberships(userId).catch(() => {})
      syncGlobal(userId).catch(() => {})
    }
    const onVisible = () => {
      if (document.visibilityState === 'visible') flush()
    }
    window.addEventListener('online', flush)
    document.addEventListener('visibilitychange', onVisible)
    const interval = setInterval(flush, 60_000)
    return () => {
      window.removeEventListener('online', flush)
      document.removeEventListener('visibilitychange', onVisible)
      clearInterval(interval)
    }
  }, [userId, blocked])

  const repair = useCallback(async () => {
    if (!userId || blocked) return 0
    await repairGlobalSync(userId).catch(() => {})
    return repairSyncedCampaigns(userId)
  }, [userId, blocked])

  return (
    <SyncContext.Provider value={{ status, repair }}>
      {blocked ? (
        <AccountSwitchGate
          failed={wipeFailed}
          onRetry={() => setAttempt((n) => n + 1)}
          onSignOut={() => void signOut()}
        />
      ) : (
        children
      )}
    </SyncContext.Provider>
  )
}
