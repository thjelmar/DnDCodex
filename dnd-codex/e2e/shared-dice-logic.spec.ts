import { test, expect } from './fixtures'
import { quickRoll } from '../src/lib/dice'
import { MAX_ROLL_FACES, MAX_ROLL_NAME, parseRollMsg, type RollMsg } from '../src/lib/diceMsg'
import { parseMsg, shouldShow } from '../src/lib/pings'
import { connectTable, getTable, MAX_TABLE_ROLLS, receiveRoll, setPrivateRolls, shareRoll, type TableHost } from '../src/lib/tableDice'

const msg = (over: Record<string, unknown> = {}) => ({
  t: 'r', id: 'a', k: 'u1', n: 'Thalia', d: false, x: 'd20+5', l: '', total: 17, g: [{ l: '1d20', r: [12] }], ...over,
})

// The pure parts of shared dice (T-266), run without a browser page.

let session = 0
const stops: (() => void)[] = []
function connect(over: Partial<TableHost> = {}) {
  const sent: RollMsg[] = []
  const send = (m: RollMsg) => (sent.push(m), true)
  stops.push(connectTable({ key: `s${session}`, userId: 'me', name: 'Ann', isDm: false, send, ...over }))
  return sent
}
test.beforeEach(() => void session++)
test.afterEach(() => stops.splice(0).forEach((s) => s()))

const roll = () => quickRoll(2, 6, 3, 'normal', 0)

test.describe('parseRollMsg', () => {
  test('passes a good roll, also through the channel parser', () => {
    expect(parseRollMsg(msg())).toEqual(msg())
    expect(parseMsg(msg())).toEqual(msg())
  })

  test('caps names, labels, dice lists and strips control characters and markup', () => {
    const m = parseRollMsg(msg({
      n: `<b>\u202e${'x'.repeat(200)}`,
      l: 'y'.repeat(200),
      g: Array.from({ length: 50 }, () => ({ l: '100d6', r: Array(100).fill(3), i: 999 })),
    }))!
    expect(m.n).toHaveLength(MAX_ROLL_NAME)
    expect(m.n).not.toMatch(/[<>\u202e]/)
    expect(m.l.length).toBeLessThanOrEqual(40)
    expect(m.g.length).toBeLessThanOrEqual(8)
    expect(m.g[0].r).toHaveLength(MAX_ROLL_FACES)
    expect(m.g[0].m).toBe(true)
    expect(m.g[0].i).toBeUndefined()
  })

  test('rejects malformed rolls', () => {
    const bads = [
    { total: 1e12 }, { total: 1.5 }, { total: '20' }, { total: NaN }, { id: '' }, { k: 7 }, { x: null },
    { g: 'no' }, { g: [null] }, { g: [{ l: 'd6', r: [0] }] }, { g: [{ l: 'd6', r: ['6'] }] },
    ]
    for (const bad of bads) expect(parseRollMsg(msg(bad)), JSON.stringify(bad)).toBeNull()
  })

  test('draws nothing on the map', () => {
    expect(shouldShow(parseMsg(msg())!, { me: 'me', sk: '', prefOn: true, hidden: false, muted: new Set() })).toBe(false)
  })
})

test.describe('the table', () => {
  test('sends your roll with your name, and lists it', () => {
    const sent = connect()
    shareRoll(roll(), 'Longsword')
    expect(sent).toHaveLength(1)
    expect(sent[0]).toMatchObject({ t: 'r', k: 'me', n: 'Ann', d: false, l: 'Longsword', x: '2d6+3' })
    expect(getTable().rolls[0]).toMatchObject({ mine: true, state: 'shared' })
  })

  test('never sends a private DM roll', () => {
    const sent = connect({ isDm: true })
    expect(getTable().privateRolls).toBe(true)
    shareRoll(roll())
    expect(sent).toHaveLength(0)
    expect(getTable().rolls[0].state).toBe('private')
    setPrivateRolls(false)
    shareRoll(roll())
    expect(sent).toHaveLength(1)
  })

  test('keeps the private switch and the rolls for the same session, and resets them for a new one', () => {
    connect({ isDm: true, key: 'k1' })
    setPrivateRolls(false)
    shareRoll(roll())
    stops.splice(0).forEach((s) => s())
    expect(getTable().connected).toBe(false)
    connect({ isDm: true, key: 'k1' })
    expect(getTable()).toMatchObject({ privateRolls: false })
    expect(getTable().rolls).toHaveLength(1)
    connect({ isDm: true, key: 'k2' })
    expect(getTable()).toMatchObject({ privateRolls: true, rolls: [] })
  })

  test('a new DM session starts private, and a player roll is always shared', () => {
    const dmSent = connect({ isDm: true, key: 'fresh' })
    expect(getTable().privateRolls).toBe(true)
    shareRoll(roll())
    expect(dmSent).toHaveLength(0)
    const playerSent = connect({ isDm: false, key: 'player' })
    shareRoll(roll())
    expect(playerSent).toHaveLength(1)
  })

  test('does nothing with no live session', () => {
    const before = getTable().rolls
    shareRoll(roll())
    receiveRoll(parseRollMsg(msg())!)
    expect(getTable().rolls).toBe(before)
  })

  test('says when a roll could not be sent', () => {
    connect({ send: () => false })
    shareRoll(roll())
    expect(getTable().rolls[0].state).toBe('unsent')
  })

  test('ignores repeats, limits a flood and keeps a short list', () => {
    connect()
    receiveRoll(parseRollMsg(msg())!, 1000)
    receiveRoll(parseRollMsg(msg())!, 1000)
    expect(getTable().rolls).toHaveLength(1)
    for (let i = 0; i < 200; i++) receiveRoll(parseRollMsg(msg({ id: `f${i}` }))!, 1000)
    expect(getTable().rolls).toHaveLength(MAX_TABLE_ROLLS)
    receiveRoll(parseRollMsg(msg({ id: 'other', k: 'u2' }))!, 1000)
    expect(getTable().rolls[0].id).toBe('other')
  })
})
