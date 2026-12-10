import { test, expect } from '@playwright/test'
import { parseMsg, shouldShow, type PingMsg, type RecvCtx } from '../src/lib/pings'
import { dragSharedWithPlayers } from '../src/lib/tabletop'
import type { SceneToken } from '../src/db/types'

// T-181: who sees a ping, cursor or token drag. The owner's decision: nothing is
// gated by role; everyone in the live session sees everyone's. Hidden tokens stay
// hidden: the DM never broadcasts a drag of a token players can't see.

const ctx = (over: Partial<RecvCtx> = {}): RecvCtx => ({ me: 'me', sk: 'scene001', prefOn: true, hidden: false, muted: new Set(), ...over })
const p = (k: string, d: boolean, s = 'scene001'): PingMsg => ({ t: 'p', s, x: 1, y: 2, c: '#E69F00', n: 'N', k, d, ts: 0 })
const g = (k: string, d: boolean, s = 'scene001'): PingMsg => ({ t: 'g', s, k, d, id: 'tok-1', x: 1, y: 2, end: false, ts: 0 })

test.describe('who sees a ping (T-181)', () => {
  test('the DM sees a player ping', () => {
    expect(shouldShow(p('player-1', false), ctx({ me: 'dm' }))).toBe(true)
  })
  test('a player sees the DM ping and another player ping', () => {
    expect(shouldShow(p('dm', true), ctx({ me: 'player-2' }))).toBe(true)
    expect(shouldShow(p('player-1', false), ctx({ me: 'player-2' }))).toBe(true)
  })
  test('an old DM client "allow players: off" message no longer gates anyone', () => {
    expect(parseMsg({ t: 'ctl', allow: false })).toEqual({ t: 'ctl', allow: false })
    expect(shouldShow({ t: 'ctl', allow: false }, ctx())).toBe(false) // control messages draw nothing
    expect(shouldShow(p('player-1', false), ctx({ me: 'player-2' }))).toBe(true)
  })
  test('your own echo, another scene, a hidden tab, pings off and a mute are skipped', () => {
    expect(shouldShow(p('me', false), ctx())).toBe(false)
    expect(shouldShow(p('player-1', false, 'otherscn'), ctx())).toBe(false)
    expect(shouldShow(p('player-1', false), ctx({ hidden: true }))).toBe(false)
    expect(shouldShow(p('player-1', false), ctx({ prefOn: false }))).toBe(false)
    expect(shouldShow(p('player-1', false), ctx({ muted: new Set(['player-1']) }))).toBe(false)
  })
  test('token drags show whatever the ping switch says, but not your own or another scene', () => {
    expect(shouldShow(g('player-1', false), ctx({ me: 'dm', prefOn: false, hidden: true }))).toBe(true)
    expect(shouldShow(g('dm', true), ctx({ me: 'player-1' }))).toBe(true)
    expect(shouldShow(g('me', false), ctx())).toBe(false)
    expect(shouldShow(g('dm', true, 'otherscn'), ctx())).toBe(false)
  })
  test('a token drag message parses and rejects junk', () => {
    expect(parseMsg({ t: 'g', s: 'scene001', k: 'u1', d: false, id: 'tok-1', x: 5, y: 6, end: true, ts: 3 })).toEqual({
      t: 'g', s: 'scene001', k: 'u1', d: false, id: 'tok-1', x: 5, y: 6, end: true, ts: 3,
    })
    expect(parseMsg({ t: 'g', s: 'scene001', k: 'u1', id: 7, x: 5, y: 6 })).toBeNull()
    expect(parseMsg({ t: 'g', s: 'scene001', k: 'u1', id: 'tok-1', x: 'a', y: 6 })).toBeNull()
  })
})

const tok = (over: Partial<SceneToken> = {}): SceneToken =>
  ({ id: 'tok-1', label: 'Goblin', color: '#f00', col: 2, row: 2, size: 1, ...over }) as SceneToken

test.describe('which token drags the DM shares (T-181)', () => {
  test('a visible token shares its drag', () => {
    expect(dragSharedWithPlayers(tok(), { col: 3, row: 3 }, null)).toBe(true)
  })
  test('a hidden token never shares its drag', () => {
    expect(dragSharedWithPlayers(tok({ hidden: true }), { col: 3, row: 3 }, null)).toBe(false)
  })
  test('under fog, a drag shares only over revealed cells', () => {
    const fog = { enabled: true, revealed: ['3,3'] }
    expect(dragSharedWithPlayers(tok(), { col: 3, row: 3 }, fog)).toBe(true)
    expect(dragSharedWithPlayers(tok(), { col: 8, row: 8 }, fog)).toBe(false)
  })
})
