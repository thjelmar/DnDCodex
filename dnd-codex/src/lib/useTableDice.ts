import { useEffect, useSyncExternalStore } from 'react'
import { useAuth } from '../auth/AuthProvider'
import { checkedListener } from './campaignRoster'
import { isDemo } from './demo'
import { isDemoCloud } from './demoLive'
import { pingTopic, type PingMsg } from './pings'
import { supabase } from './supabase'
import { connectTable, getTable, receiveRoll, subscribeTable, type TableState } from './tableDice'
import { pingRegistry } from './usePings'

/** The shared rolls of the current live session. */
export function useTableDice(): TableState {
  return useSyncExternalStore(subscribeTable, getTable, getTable)
}

interface Opts {
  /** Cloud campaign id; null = no live session, so nothing is shared. */
  campaignId: string | null | undefined
  /** When the live session started; a new session starts an empty list. */
  startedAt: string | null | undefined
  userId: string | null | undefined
  name: string
  isDm: boolean
}

/**
 * Share rolls while a page of a live session is open. Rolls travel on the campaign's
 * private ping channel (only campaign members can join it), so no database change
 * is needed and nothing is stored.
 */
export function useTableDiceHost({ campaignId, startedAt, userId, name, isDm }: Opts): void {
  const { session } = useAuth()
  const token = session?.access_token ?? null
  const usable = campaignId && (isDemoCloud(campaignId) || (token && supabase && !isDemo()))
  const topic = usable && startedAt && userId ? pingTopic(campaignId) : null

  useEffect(() => {
    if (!topic || !userId || !campaignId) return
    try {
      if (!isDemo()) void supabase!.realtime.setAuth(token)
    } catch {
      /* the session token is applied on the next refresh */
    }
    const shared = pingRegistry.acquire(topic)
    if (!shared) return
    const checked = checkedListener(campaignId, (m) => {
      if (m.t === 'r') receiveRoll(m)
    })
    const onMsg = (m: PingMsg) => {
      if (m.t === 'r') checked.listen(m)
    }
    shared.onMsg.add(onMsg)
    const disconnect = connectTable({
      key: `${topic}|${startedAt}`,
      userId,
      name,
      isDm,
      send: (m) => pingRegistry.send(shared, m),
    })
    return () => {
      disconnect()
      checked.stop()
      shared.onMsg.delete(onMsg)
      pingRegistry.release(topic)
    }
  }, [topic, campaignId, startedAt, userId, name, isDm, token])
}
