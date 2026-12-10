import { parseMsg, type PingMsg } from './pings'

// The shared Broadcast channel for map pings, cursors and live token drags
// (T-102, T-181). No React and no Supabase import, so tests can drive it with an
// in-memory client.
//
// supabase.channel(name) returns the existing channel for a repeated name, and
// adding callbacks to a subscribed one throws. Several boards can mount at once
// (compact and full screen), so they share one channel by reference count.
//
// T-181: a board that unmounts and remounts (the player's board does this once
// when the live scene arrives; the DM's does on full screen) used to remove the
// channel and open it again at once. removeChannel is async, so channel(name)
// handed back the old, leaving channel, its subscribe() did nothing, and that
// client stayed offline: its pings were dropped without a word. Now a released
// channel stays open for a short grace period (a remount reuses it), and a
// channel opened while the old one is still leaving waits for it to go.

/** The parts of a Realtime channel this module uses. */
export interface ChannelLike {
  on(type: 'broadcast', filter: { event: string }, cb: (e: { payload: unknown }) => void): ChannelLike
  subscribe(cb: (status: string) => void): unknown
  send(p: { type: 'broadcast'; event: string; payload: PingMsg }): unknown
}

/** The parts of a Supabase (or demo) client this module uses. */
export interface ClientLike {
  channel(topic: string, opts: { config: { private: boolean; broadcast: { self: boolean } } }): ChannelLike
  removeChannel(ch: ChannelLike): unknown
}

export interface Shared {
  ch: ChannelLike | null
  refs: number
  online: boolean
  onMsg: Set<(m: PingMsg) => void>
  onStatus: Set<(online: boolean) => void>
  /** Pending removal after the last board let go. */
  timer: ReturnType<typeof setTimeout> | null
}

/** How long a released channel stays open for a remounting board. */
export const RELEASE_GRACE_MS = 3000

export function createPingRegistry(client: () => ClientLike | null, opts: { graceMs?: number } = {}) {
  const graceMs = opts.graceMs ?? RELEASE_GRACE_MS
  const registry = new Map<string, Shared>()
  /** Channels still leaving, by topic: a new one waits for the old one. */
  const leaving = new Map<string, Promise<unknown>>()

  function open(topic: string, s: Shared, c: ClientLike) {
    const ch = c.channel(topic, { config: { private: true, broadcast: { self: false } } })
    s.ch = ch
    ch.on('broadcast', { event: 'm' }, (e) => {
      const m = parseMsg(e.payload)
      if (m) s.onMsg.forEach((fn) => fn(m))
    }).subscribe((status) => {
      s.online = status === 'SUBSCRIBED'
      s.onStatus.forEach((fn) => fn(s.online))
    })
  }

  function acquire(topic: string): Shared | null {
    const c = client()
    if (!c) return null
    let s = registry.get(topic)
    if (!s) {
      const fresh: Shared = { ch: null, refs: 0, online: false, onMsg: new Set(), onStatus: new Set(), timer: null }
      registry.set(topic, fresh)
      const wait = leaving.get(topic)
      if (wait) {
        void wait.then(() => {
          if (registry.get(topic) === fresh && !fresh.ch) open(topic, fresh, c)
        })
      } else open(topic, fresh, c)
      s = fresh
    }
    if (s.timer) {
      clearTimeout(s.timer) // a remount: keep the joined channel
      s.timer = null
    }
    s.refs++
    return s
  }

  function release(topic: string): void {
    const s = registry.get(topic)
    if (!s || s.refs <= 0) return
    if (--s.refs > 0) return
    s.timer = setTimeout(() => {
      s.timer = null
      if (registry.get(topic) !== s || s.refs > 0) return
      registry.delete(topic)
      s.online = false
      const c = client()
      if (!s.ch || !c) return
      const done: Promise<unknown> = Promise.resolve(c.removeChannel(s.ch))
        .catch(() => undefined)
        .finally(() => {
          if (leaving.get(topic) === done) leaving.delete(topic)
        })
      leaving.set(topic, done)
    }, graceMs)
  }

  /** Send when joined; returns false when the message was dropped. */
  function send(s: Shared | null, msg: PingMsg): boolean {
    if (!s || !s.online || !s.ch) return false
    void s.ch.send({ type: 'broadcast', event: 'm', payload: msg })
    return true
  }

  return { acquire, release, send }
}
