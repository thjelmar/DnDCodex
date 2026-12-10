import { test, expect } from '@playwright/test'
import { createPingRegistry, type ChannelLike, type ClientLike } from '../src/lib/pingChannel'
import type { PingMsg } from '../src/lib/pings'

// T-181: player pings never reached the DM. The ping channel registry runs here
// against an in-memory Realtime server that copies realtime-js: channel(name)
// returns the existing channel while an old one is still leaving, subscribe()
// on a channel that isn't closed does nothing, and removeChannel is async. The
// player's board always remounts once (compact board, then the live board),
// and the DM's remounts on full screen, so a remount must not leave a client
// silently offline.

const tick = (ms = 0) => new Promise((r) => setTimeout(r, ms))

class FakeServer {
  joined = new Set<FakeChannel>()
  deliver(from: FakeChannel, payload: unknown) {
    for (const ch of this.joined) if (ch !== from && ch.topic === from.topic && ch.state === 'joined') ch.handlers.forEach((h) => h({ payload }))
  }
}

class FakeChannel implements ChannelLike {
  state: 'closed' | 'joining' | 'joined' | 'leaving' = 'closed'
  handlers: ((e: { payload: unknown }) => void)[] = []
  constructor(
    readonly topic: string,
    private server: FakeServer,
  ) {}
  on(_type: 'broadcast', _filter: { event: string }, cb: (e: { payload: unknown }) => void) {
    this.handlers.push(cb)
    return this
  }
  subscribe(cb: (status: string) => void) {
    if (this.state !== 'closed') return this // realtime-js: a second subscribe is a no-op
    this.state = 'joining'
    setTimeout(() => {
      if (this.state !== 'joining') return
      this.state = 'joined'
      this.server.joined.add(this)
      cb('SUBSCRIBED')
    }, 1)
    return this
  }
  send(p: { payload: PingMsg }) {
    if (this.state === 'joined') this.server.deliver(this, p.payload)
  }
}

class FakeClient implements ClientLike {
  channels: FakeChannel[] = []
  constructor(private server: FakeServer) {}
  channel(topic: string) {
    const found = this.channels.find((c) => c.topic === topic)
    if (found) return found
    const ch = new FakeChannel(topic, this.server)
    this.channels.push(ch)
    return ch
  }
  async removeChannel(ch: ChannelLike) {
    const c = ch as FakeChannel
    c.state = 'leaving'
    await tick(5) // the leave round trip
    c.state = 'closed'
    this.server.joined.delete(c)
    this.channels = this.channels.filter((x) => x !== c)
  }
}

const TOPIC = 'pings:00000000-0000-4000-8000-000000000001'

/** One browser (DM or player): its own client and registry. */
function browser(server: FakeServer) {
  const client = new FakeClient(server)
  const reg = createPingRegistry(() => client)
  /** Mount a board: join the channel and record what arrives. */
  const mount = () => {
    const s = reg.acquire(TOPIC)!
    const got: PingMsg[] = []
    const fn = (m: PingMsg) => got.push(m)
    s.onMsg.add(fn)
    return {
      got,
      send: (m: PingMsg) => reg.send(s, m),
      get online() {
        return s.online
      },
      unmount: () => {
        s.onMsg.delete(fn)
        reg.release(TOPIC)
      },
    }
  }
  return { mount }
}

const ping = (k: string, d: boolean): PingMsg => ({ t: 'p', s: 'scene001', x: 120, y: 80, c: '#E69F00', n: d ? 'DM' : 'Brannoc', k, d, ts: 1 })

test.describe('ping transport (T-181)', () => {
  test('a player ping reaches the DM after the player board remounts', async () => {
    const server = new FakeServer()
    const dm = browser(server).mount()
    const player = browser(server)
    const compact = player.mount()
    await tick(10)
    compact.unmount() // the live scene arrives: the compact board gives way to the live board
    const board = player.mount()
    await tick(30)
    expect(board.online).toBe(true)
    expect(board.send(ping('player-1', false))).toBe(true)
    expect(dm.got.map((m) => m.t === 'p' && m.k)).toEqual(['player-1'])
  })

  test('a DM ping reaches every player after the DM board remounts', async () => {
    const server = new FakeServer()
    const dmBrowser = browser(server)
    const first = dmBrowser.mount()
    const p1 = browser(server).mount()
    const p2 = browser(server).mount()
    await tick(10)
    first.unmount() // full screen: the board remounts
    const dm = dmBrowser.mount()
    await tick(30)
    expect(dm.send(ping('dm-1', true))).toBe(true)
    expect(p1.got).toHaveLength(1)
    expect(p2.got).toHaveLength(1)
  })

  test('a player ping reaches another player', async () => {
    const server = new FakeServer()
    browser(server).mount() // the DM
    const a = browser(server).mount()
    const b = browser(server).mount()
    await tick(10)
    expect(a.send(ping('player-a', false))).toBe(true)
    expect(b.got.map((m) => m.t === 'p' && m.k)).toEqual(['player-a'])
  })

  test('token drags travel both ways', async () => {
    const server = new FakeServer()
    const dm = browser(server).mount()
    const player = browser(server).mount()
    await tick(10)
    const drag = (k: string, d: boolean, id: string): PingMsg => ({ t: 'g', s: 'scene001', k, d, id, x: 210, y: 140, end: false, ts: 1 })
    player.send(drag('player-1', false, 'tok-brannoc'))
    dm.send(drag('dm-1', true, 'tok-goblin'))
    expect(dm.got).toEqual([drag('player-1', false, 'tok-brannoc')])
    expect(player.got).toEqual([drag('dm-1', true, 'tok-goblin')])
  })

  test('a late remount still leaves the channel once nobody uses it', async () => {
    const server = new FakeServer()
    const client = new FakeClient(server)
    const reg = createPingRegistry(() => client, { graceMs: 20 })
    reg.acquire(TOPIC)
    await tick(10)
    reg.release(TOPIC)
    await tick(60)
    expect(client.channels).toHaveLength(0)
  })
})
