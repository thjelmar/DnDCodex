import { useEffect, useRef, useState } from 'react'
import { supabase } from './supabase'
import { isDemo } from './demo'
import { isDemoCloud, useDemoLive } from './demoLive'
import { useAuth } from '../auth/AuthProvider'
import { readLiveSession, type LiveSession } from '../auth/cloud'

// Subscribes a player to the campaign's live-session signal. Returns the live
// session while the DM has one running (from Run mode's "Start live session"),
// or null. A row older than STALE_MS is treated as null — a safety net for a
// session the DM forgot to end (no heartbeat in v1).
const STALE_MS = 12 * 60 * 60 * 1000
/** After a failed read, try again this soon (the Realtime channel may be down too). */
const RETRY_MS = 5000

export interface LiveSessionState {
  live: LiveSession | null
  /** True once a read has succeeded for this campaign. Until then `live` is
   *  null because nobody knows yet, not because no session is running (T-177). */
  loaded: boolean
  /** The latest read failed. `live` keeps the last known value meanwhile. */
  error: boolean
  /** Read again now. */
  retry: () => void
}

export function useLiveSession(linkedCampaignId: string | undefined | null): LiveSession | null {
  return useLiveSessionState(linkedCampaignId).live
}

export function useLiveSessionState(linkedCampaignId: string | undefined | null): LiveSessionState {
  const [live, setLive] = useState<LiveSession | null>(null)
  const [loaded, setLoaded] = useState(false)
  const [error, setError] = useState(false)
  const refreshRef = useRef<() => void>(() => {})
  const demo = useDemoLive()
  // Gate the Realtime channel on the auth token (see SharedGallery for why).
  const { session } = useAuth()
  const token = session?.access_token ?? null
  // What is known belongs to one campaign: a new campaign starts unknown. A new
  // token for the same campaign (an hourly refresh) keeps what is known.
  const knownFor = useRef<string | null>(null)

  useEffect(() => {
    // Demo never touches Supabase: no live session, no fetch, no channel.
    // Signed out, there is no account to read a live session for, so skip the
    // read too (T-53). The effect reruns when the token arrives.
    if (!linkedCampaignId || isDemo() || !token) {
      knownFor.current = null
      setLive(null)
      setLoaded(false)
      setError(false)
      return
    }
    if (knownFor.current !== linkedCampaignId) {
      knownFor.current = linkedCampaignId
      setLive(null)
      setLoaded(false)
      setError(false)
    }
    let cancelled = false
    let retryTimer: ReturnType<typeof setTimeout> | null = null
    const fresh = (ls: LiveSession | null) =>
      ls && Date.now() - new Date(ls.startedAt).getTime() < STALE_MS ? ls : null
    const refresh = async () => {
      if (retryTimer) clearTimeout(retryTimer)
      retryTimer = null
      try {
        const ls = await readLiveSession(linkedCampaignId)
        if (cancelled) return
        setLive(fresh(ls))
        setLoaded(true)
        setError(false)
      } catch {
        // A failed read is not an ended session: keep what we knew and try again.
        if (cancelled) return
        setError(true)
        retryTimer = setTimeout(refresh, RETRY_MS)
      }
    }
    refreshRef.current = () => void refresh()
    refresh()
    if (!supabase) return () => {
      cancelled = true
      if (retryTimer) clearTimeout(retryTimer)
    }
    let timer: ReturnType<typeof setTimeout> | null = null
    const schedule = () => {
      if (timer) clearTimeout(timer)
      timer = setTimeout(refresh, 300)
    }
    const channel = supabase
      // Unique per subscriber: supabase.channel() returns the EXISTING channel for a
      // repeated name, and adding callbacks to an already-subscribed one throws — so
      // two components on one page (e.g. Run mode's header + its battle map) collide.
      .channel(`live-session-${linkedCampaignId}-${crypto.randomUUID().slice(0, 8)}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'live_sessions', filter: `campaign_id=eq.${linkedCampaignId}` },
        schedule,
      )
      .subscribe()
    return () => {
      cancelled = true
      if (timer) clearTimeout(timer)
      if (retryTimer) clearTimeout(retryTimer)
      refreshRef.current = () => {}
      supabase!.removeChannel(channel)
    }
  }, [linkedCampaignId, token])

  const retry = () => refreshRef.current()
  // The demo's faux session (lib/demoLive.ts).
  if (isDemoCloud(linkedCampaignId)) return { live: demo.live ? demo.session : null, loaded: true, error: false, retry }
  return { live, loaded, error, retry }
}
