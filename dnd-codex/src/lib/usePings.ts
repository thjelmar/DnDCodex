import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { supabase } from './supabase'
import { isDemo } from './demo'
import { checkedListener } from './campaignRoster'
import { emitDemoPing, isDemoCloud, onDemoPing } from './demoLive'
import { useAuth } from '../auth/AuthProvider'
import { createPingRegistry, type ChannelLike, type ClientLike, type Shared } from './pingChannel'
import {
  CURSOR_FADE_MS,
  CURSOR_IDLE_MS,
  CURSOR_INTERVAL_MS,
  DEFAULT_ACCENT,
  MAX_CURSORS,
  MAX_PINGS,
  MAX_PINGS_PER_SENDER,
  PING_BURST,
  PING_LIFE_MS,
  PING_MIN_GAP_MS,
  PING_WINDOW_MS,
  PINGS_PREF_EVENT,
  RECV_BURST,
  allowSend,
  colorFor,
  pingTopic,
  readDmPingColor,
  readPingsPref,
  sceneKey,
  shouldShow,
  writeDmPingColor,
  writePingsPref,
  upsertLocalCursor,
  type PingMsg,
} from './pings'

// Ephemeral map pings, cursors and live token drags over Supabase Realtime
// Broadcast (T-102, T-181). Nothing is written to the database. The channel is
// private: only campaign members can join (RLS on realtime.messages, see the
// pings migration). Nobody's role gates what is shown: the DM and every player
// see each other's pings and drags. The demo and signed-out users never open a
// channel; their own pings still animate locally so the feature stays visible.

export interface PingItem {
  id: string
  k: string
  x: number
  y: number
  color: string
  name: string
  local: boolean
  at: number
}

export interface CursorItem {
  k: string
  x: number
  y: number
  color: string
  name: string
  local: boolean
  ending: boolean
  last: number
}

/** Another user's token drag in progress (T-181): the token's center on the board. */
export interface DragItem {
  /** Token id. */
  id: string
  /** Sender key (user id). */
  k: string
  /** Sent by the DM. */
  d: boolean
  x: number
  y: number
  /** Dropped: shown at the drop point until the saved move arrives. */
  ending: boolean
  last: number
}

export interface PingsApi {
  /** Pings and cursors are on for this user (the local preference). */
  enabled: boolean
  /** The broadcast channel is joined. False in the demo and offline. */
  online: boolean
  isDm: boolean
  items: PingItem[]
  cursors: CursorItem[]
  /** Other users' token drags in progress. */
  drags: DragItem[]
  /** Latest screen reader announcement. */
  announce: string
  sendPing: (x: number, y: number) => void
  sendCursor: (x: number, y: number, end: boolean) => void
  /** Share a token drag live (board point of the token's center). */
  sendDrag: (id: string, x: number, y: number, end: boolean) => void
  cursorIntervalMs: number
  /** Click-to-ping tool (touch users and anyone who prefers a tool). */
  pingTool: boolean
  setPingTool: (on: boolean) => void
  /** DM controls. */
  muted: ReadonlySet<string>
  toggleMute: (k: string) => void
  roster: { k: string; name: string; color: string }[]
  myColor: string
  setMyColor: (c: string) => void
  /** Local preference (Preferences, and the board menu). */
  prefOn: boolean
  setPrefOn: (on: boolean) => void
}

/** A dropped drag stays at its drop point this long, until the saved move lands. */
const DRAG_HOLD_MS = 1500
/** A drag that stops updating (the sender left) is dropped after this long. */
const DRAG_IDLE_MS = 4000

// --- shared channel registry (lib/pingChannel.ts) ----------------------------

/** The demo's in-memory stand-in for a Realtime client (lib/demoLive.ts). */
const demoClient: ClientLike = {
  channel() {
    let handler: ((e: { payload: unknown }) => void) | null = null
    let off: (() => void) | null = null
    const ch: ChannelLike & { off: () => void } = {
      on(_type, _filter, cb) {
        handler = cb
        return ch
      },
      subscribe(cb) {
        off = onDemoPing((m) => handler?.({ payload: m }))
        cb('SUBSCRIBED')
        return ch
      },
      send(p) {
        emitDemoPing(p.payload)
      },
      off: () => off?.(),
    }
    return ch
  },
  removeChannel(ch) {
    ;(ch as ChannelLike & { off: () => void }).off()
  },
}

/** Shared with useTableDice.ts: a campaign has one channel. */
export const pingRegistry = createPingRegistry(() => (isDemo() ? demoClient : (supabase as unknown as ClientLike | null)))

function accent(): string {
  try {
    const v = getComputedStyle(document.documentElement).getPropertyValue('--accent').trim()
    return /^#[0-9a-fA-F]{6}$/.test(v) ? v : DEFAULT_ACCENT
  } catch {
    return DEFAULT_ACCENT
  }
}

export function usePingsPref(): [boolean, (on: boolean) => void] {
  const [on, setOn] = useState(readPingsPref)
  useEffect(() => {
    const sync = () => setOn(readPingsPref())
    window.addEventListener(PINGS_PREF_EVENT, sync)
    window.addEventListener('storage', sync)
    return () => {
      window.removeEventListener(PINGS_PREF_EVENT, sync)
      window.removeEventListener('storage', sync)
    }
  }, [])
  return [on, writePingsPref]
}

interface Opts {
  /** Cloud campaign id; null = no channel (demo, signed out, not shared). */
  campaignId: string | null | undefined
  sceneId: string
  userId: string | null | undefined
  name: string
  /** The member's saved battle-map color, if any. */
  savedColor?: string | null
  isDm: boolean
}

export function usePings({ campaignId, sceneId, userId, name, savedColor, isDm }: Opts): PingsApi {
  const { session } = useAuth()
  const token = session?.access_token ?? null
  const [prefOn, setPrefOn] = usePingsPref()
  const [online, setOnline] = useState(false)
  const [items, setItems] = useState<PingItem[]>([])
  const [cursors, setCursors] = useState<CursorItem[]>([])
  const [drags, setDrags] = useState<DragItem[]>([])
  const [announce, setAnnounce] = useState('')
  const [muted, setMuted] = useState<ReadonlySet<string>>(new Set())
  const [roster, setRoster] = useState<{ k: string; name: string; color: string }[]>([])
  const [pingTool, setPingTool] = useState(false)
  const [dmColor, setDmColor] = useState<string | null>(readDmPingColor)

  const me = userId ?? 'local'
  const myColor = colorFor(me, isDm ? dmColor ?? savedColor : savedColor, isDm ? accent() : null)
  const enabled = prefOn

  // Latest values for callbacks that outlive a render.
  const live = useRef({ me, name, myColor, isDm, muted, prefOn, online, sk: sceneKey(sceneId) })
  live.current = { me, name, myColor, isDm, muted, prefOn, online, sk: sceneKey(sceneId) }
  const topic =
    campaignId && isDemoCloud(campaignId)
      ? pingTopic(campaignId)
      : campaignId && token && supabase && !isDemo()
        ? pingTopic(campaignId)
        : null
  const sharedRef = useRef<Shared | null>(null)
  const sendLog = useRef<number[]>([])
  const recvLog = useRef(new Map<string, number[]>())
  const lastAnnounce = useRef(new Map<string, number>())
  const dragSend = useRef<{ at: number; timer: number; pending: PingMsg | null }>({ at: 0, timer: 0, pending: null })

  const sendRaw = useCallback((msg: PingMsg) => {
    pingRegistry.send(sharedRef.current, msg)
  }, [])

  // Join the channel.
  useEffect(() => {
    if (!topic || !campaignId) {
      setOnline(false)
      return
    }
    try {
      if (!isDemo()) void supabase!.realtime.setAuth(token)
    } catch {
      /* the session token is applied on the next refresh */
    }
    const s = pingRegistry.acquire(topic)
    if (!s) return
    sharedRef.current = s
    const onStatus = (isOn: boolean) => {
      setOnline(isOn)
      if (isOn) {
        // Reconnect: nothing is replayed.
        setCursors((cs) => cs.filter((c) => c.local))
        setDrags([])
      }
    }
    const checked = checkedListener(campaignId, receive)
    const onMsg = checked.listen
    s.onStatus.add(onStatus)
    s.onMsg.add(onMsg)
    onStatus(s.online)
    return () => {
      s.onStatus.delete(onStatus)
      s.onMsg.delete(onMsg)
      checked.stop()
      sharedRef.current = null
      pingRegistry.release(topic)
      setOnline(false)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [topic, token])

  function receive(m: PingMsg) {
    const L = live.current
    const ctx = { me: L.me, sk: L.sk, prefOn: L.prefOn, hidden: document.visibilityState === 'hidden', muted: L.muted }
    if (!shouldShow(m, ctx)) return
    const now = Date.now()
    if (m.t === 'g') {
      setDrags((ds) => [...ds.filter((x) => x.id !== m.id), { id: m.id, k: m.k, d: m.d, x: m.x, y: m.y, ending: m.end, last: now }])
      return
    }
    if (m.t !== 'p' && m.t !== 'c') return
    const log = recvLog.current.get(m.k) ?? []
    while (log.length && now - log[0] > PING_WINDOW_MS) log.shift()
    if (m.t === 'p') {
      if (log.length >= RECV_BURST) return
      log.push(now)
    }
    recvLog.current.set(m.k, log)
    setRoster((r) => (r.some((x) => x.k === m.k && x.name === m.n && x.color === m.c) ? r : [...r.filter((x) => x.k !== m.k), { k: m.k, name: m.n, color: m.c }]))
    if (m.t === 'p') {
      addPing({ id: crypto.randomUUID(), k: m.k, x: m.x, y: m.y, color: m.c, name: m.n, local: false, at: now })
      const last = lastAnnounce.current.get(m.k) ?? 0
      if (now - last > 3000) {
        lastAnnounce.current.set(m.k, now)
        setAnnounce(`${m.n} pinged the map`)
      }
    } else {
      setCursors((cs) => {
        const rest = cs.filter((c) => c.k !== m.k || c.local)
        const prev = cs.find((c) => c.k === m.k && !c.local)
        if (!prev && rest.filter((c) => !c.local).length >= MAX_CURSORS) return cs
        return [...rest, { k: m.k, x: m.x, y: m.y, color: m.c, name: m.n, local: false, ending: m.end, last: now }]
      })
    }
  }

  function addPing(p: PingItem) {
    setItems((list) => {
      let next = [...list, p]
      const mine = next.filter((x) => x.k === p.k)
      if (mine.length > MAX_PINGS_PER_SENDER) {
        const drop = new Set(mine.slice(0, mine.length - MAX_PINGS_PER_SENDER).map((x) => x.id))
        next = next.filter((x) => !drop.has(x.id))
      }
      return next.length > MAX_PINGS ? next.slice(next.length - MAX_PINGS) : next
    })
  }

  // Prune expired pings, fade idle cursors and drop finished drags while anything is on screen.
  const active = items.length > 0 || cursors.length > 0 || drags.length > 0
  useEffect(() => {
    if (!active) return
    const id = window.setInterval(() => {
      const now = Date.now()
      setItems((l) => {
        const next = l.filter((p) => now - p.at < PING_LIFE_MS + 100)
        return next.length === l.length ? l : next
      })
      setCursors((cs) => {
        let changed = false
        const next: CursorItem[] = []
        for (const c of cs) {
          if (!c.ending && now - c.last > CURSOR_IDLE_MS) {
            changed = true
            next.push({ ...c, ending: true, last: now })
          } else if (c.ending && now - c.last > CURSOR_FADE_MS) {
            changed = true
          } else next.push(c)
        }
        return changed ? next : cs
      })
      setDrags((ds) => {
        const next = ds.filter((g) => now - g.last < (g.ending ? DRAG_HOLD_MS : DRAG_IDLE_MS))
        return next.length === ds.length ? ds : next
      })
    }, 200)
    return () => window.clearInterval(id)
  }, [active])

  // Turning pings off clears the pings and cursors showing (drags stay: they are the table moving).
  useEffect(() => {
    if (!enabled) {
      setItems([])
      setCursors([])
    }
  }, [enabled])

  const sendPing = useCallback(
    (x: number, y: number) => {
      const L = live.current
      if (!L.prefOn) return
      const now = Date.now()
      if (!allowSend(sendLog.current, now, PING_MIN_GAP_MS, PING_BURST, PING_WINDOW_MS)) return
      addPing({ id: crypto.randomUUID(), k: L.me, x, y, color: L.myColor, name: 'You', local: true, at: now })
      sendRaw({ t: 'p', s: L.sk, x, y, c: L.myColor, n: L.name, k: L.me, d: L.isDm, ts: now })
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [sendRaw],
  )

  const sendCursor = useCallback(
    (x: number, y: number, end: boolean) => {
      const L = live.current
      if (!L.prefOn) return
      const now = Date.now()
      // Always draw your own cursor locally, online or not: the channel never echoes it back.
      // Remote cursors are never local, so this replaces only your previous local copy.
      setCursors((cs) => upsertLocalCursor(cs, { k: L.me, x, y, color: L.myColor, name: 'You', local: true, ending: end, last: now }))
      sendRaw({ t: 'c', s: L.sk, x, y, c: L.myColor, n: L.name, k: L.me, d: L.isDm, ts: now, end })
    },
    [sendRaw],
  )

  // Token drags go out at the cursor rate; the latest point waits for the next
  // slot, and the drop is sent at once.
  const sendDrag = useCallback(
    (id: string, x: number, y: number, end: boolean) => {
      const L = live.current
      const q = dragSend.current
      const now = Date.now()
      const msg: PingMsg = { t: 'g', s: L.sk, k: L.me, d: L.isDm, id, x, y, end, ts: now }
      if (end || now - q.at >= CURSOR_INTERVAL_MS) {
        window.clearTimeout(q.timer)
        q.timer = 0
        q.pending = null
        q.at = now
        sendRaw(msg)
        return
      }
      q.pending = msg
      if (!q.timer) {
        q.timer = window.setTimeout(() => {
          q.timer = 0
          if (q.pending) {
            q.at = Date.now()
            sendRaw(q.pending)
            q.pending = null
          }
        }, Math.max(0, CURSOR_INTERVAL_MS - (now - q.at)))
      }
    },
    [sendRaw],
  )
  useEffect(() => () => window.clearTimeout(dragSend.current.timer), [])

  const toggleMute = useCallback((k: string) => {
    setMuted((m) => {
      const n = new Set(m)
      if (n.has(k)) n.delete(k)
      else n.add(k)
      return n
    })
    setCursors((cs) => cs.filter((c) => c.k !== k))
  }, [])

  const setMyColor = useCallback((c: string) => {
    writeDmPingColor(c)
    setDmColor(c)
  }, [])

  return useMemo(
    () => ({
      enabled,
      online,
      isDm,
      items,
      cursors,
      drags,
      announce,
      sendPing,
      sendCursor,
      sendDrag,
      cursorIntervalMs: CURSOR_INTERVAL_MS,
      pingTool,
      setPingTool,
      muted,
      toggleMute,
      roster,
      myColor,
      setMyColor,
      prefOn,
      setPrefOn,
    }),
    [enabled, online, isDm, items, cursors, drags, announce, sendPing, sendCursor, sendDrag, pingTool, muted, toggleMute, roster, myColor, setMyColor, prefOn, setPrefOn],
  )
}
