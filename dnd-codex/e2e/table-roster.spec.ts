import { test, expect } from '@playwright/test'
import type { PingMsg } from '../src/lib/pings'
import { createTableRoster, fromMember, RELOAD_MS, type RosterRow } from '../src/lib/tableRoster'

// T-284: a live message's sender name and DM flag come from the campaign's
// member list, and a sender who isn't a member is ignored. Run without a page.

const rows: RosterRow[] = [
  { userId: 'dm-id', role: 'dm', displayName: 'Morgan' },
  { userId: 'ann-id', role: 'player', displayName: 'Ann' },
]

const roll = (k: string, n: string, d: boolean): PingMsg => ({ t: 'r', id: 'r1', k, n, d, x: 'd20', l: '', total: 4, g: [] })
const drag = (k: string, d: boolean): PingMsg => ({ t: 'g', s: 's', k, d, id: 'tok', x: 1, y: 2, end: false, ts: 0 })
const ping = (k: string, n: string, d: boolean): PingMsg => ({ t: 'p', s: 's', x: 1, y: 2, c: '#E69F00', n, k, d, ts: 0 })

/** What the roster hands on for one message; null when it is ignored. */
async function received(roster: ReturnType<typeof createTableRoster>, m: PingMsg) {
  let out: PingMsg | null = null
  await roster.verify(m, (v) => void (out = v))
  return out as PingMsg | null
}

test.describe('who a live message is from (T-284)', () => {
  test('the name and DM flag come from the member list', async () => {
    const roster = createTableRoster(async () => rows)
    expect(await received(roster, roll('ann-id', 'Morgan', true))).toMatchObject({ n: 'Ann', d: false })
    expect(await received(roster, ping('dm-id', 'Ann', false))).toMatchObject({ n: 'Morgan', d: true })
    expect(await received(roster, drag('ann-id', true))).toMatchObject({ d: false })
  })

  test('a sender who is not a member is ignored', async () => {
    const roster = createTableRoster(async () => rows)
    for (const m of [roll('nobody', 'Ann', false), drag('nobody', true), ping('', 'Ann', false)]) {
      expect(await received(roster, m)).toBeNull()
    }
  })

  test('messages without a sender pass unchanged', async () => {
    const roster = createTableRoster(async () => rows)
    expect(await received(roster, { t: 'hello' })).toEqual({ t: 'hello' })
  })

  test('a DM with no profile name shows as DM', () => {
    expect(fromMember(roll('dm-id', 'x', false), { userId: 'dm-id', role: 'dm', displayName: 'Player' })).toMatchObject({ n: 'DM' })
  })

  test('a late joiner is found by reading the list again, at most once per wait', async () => {
    let now = 0
    let reads = 0
    let list = rows
    const roster = createTableRoster(async () => (reads++, list), () => now)
    await received(roster, drag('ann-id', false))
    expect(reads).toBe(1)
    list = [...rows, { userId: 'bo-id', role: 'player', displayName: 'Bo' }]
    for (let i = 0; i < 20; i++) expect(await received(roster, drag('bo-id', false))).toBeNull()
    expect(reads).toBe(1)
    now = RELOAD_MS
    expect(await received(roster, roll('bo-id', 'Bo', false))).toMatchObject({ n: 'Bo' })
    expect(reads).toBe(2)
  })

  test('a failed read keeps the list it had and is tried again', async () => {
    let now = 0
    let fail = true
    const roster = createTableRoster(async () => {
      if (fail) throw new Error('offline')
      return rows
    }, () => now)
    expect(await received(roster, drag('ann-id', false))).toBeNull()
    fail = false
    now = RELOAD_MS
    expect(await received(roster, drag('ann-id', false))).not.toBeNull()
    fail = true
    now = RELOAD_MS * 2
    await received(roster, drag('nobody', false))
    expect(await received(roster, drag('ann-id', false))).not.toBeNull()
  })
})
