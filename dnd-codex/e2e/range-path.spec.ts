import { test, expect } from '@playwright/test'
import { drawnRingCells, reachableCells } from '../src/lib/rangePath'
import { playerSide, ringObstacles, type ObstacleToken } from '../src/lib/rangeObstacles'
import { ringCells } from '../src/lib/rangeRing'

// T-133: the path-aware range as a pure function. No browser.

const bounds = { cols: 30, rows: 30 }
const k = (c: number, r: number) => `${c},${r}`
const set = (cells: [number, number][]) => new Set(cells.map(([c, r]) => k(c, r)))
const wallColumn = (col: number, from: number, to: number) =>
  Array.from({ length: to - from + 1 }, (_, i) => k(col, from + i))

test('open ground matches the plain ring (standard, 5-10-5, Large)', () => {
  for (const rule of ['standard', '5-10-5'] as const) {
    for (const size of [1, 2]) {
      const token = { col: 10, row: 10, size }
      const squares = 6
      const got = set(reachableCells({ token, squares, rule, bounds }).cells)
      const want = set(ringCells(token, squares, rule, bounds))
      expect([...got].sort()).toEqual([...want].sort())
    }
  }
})

test('a wall forces a detour', () => {
  // Wall in column 12, rows 5 to 15. Token at 10,10 with 6 squares.
  const token = { col: 10, row: 10, size: 1 }
  const blocked = wallColumn(12, 5, 15)
  const r = reachableCells({ token, squares: 6, bounds, blocked })
  expect(r.cost.has(k(12, 10))).toBe(false)
  // Cell just behind the wall: straight line is 3, the detour round row 4 or 16 is far more.
  expect(r.cost.has(k(13, 10))).toBe(false)
  // The ring is smaller than open ground.
  const open = reachableCells({ token, squares: 6, bounds })
  expect(r.cells.length).toBeLessThan(open.cells.length)
})

test('a gap in the wall is used and costs the detour', () => {
  const token = { col: 10, row: 10, size: 1 }
  const blocked = wallColumn(12, 5, 15).filter((x) => x !== k(12, 12))
  const r = reachableCells({ token, squares: 6, bounds, blocked })
  // No corner cutting: 11,11 then 11,12 then the gap at 12,12 is 3 steps, not 2.
  expect(r.cost.get(k(12, 12))).toBe(3)
  expect(r.cost.get(k(13, 12))).toBe(4)
  // Straight-line distance to 13,10 is 3. Through the gap it is 6.
  expect(r.cost.get(k(13, 10))).toBe(6)
})

test('no corner cutting by default, allowed when asked', () => {
  const token = { col: 10, row: 10, size: 1 }
  const blocked = [k(11, 10)]
  const strict = reachableCells({ token, squares: 1, bounds, blocked })
  expect(strict.cost.has(k(11, 11))).toBe(false)
  const loose = reachableCells({ token, squares: 1, bounds, blocked, cornerCutting: true })
  expect(loose.cost.has(k(11, 11))).toBe(true)
})

test('difficult terrain halves reach through it', () => {
  const token = { col: 10, row: 10, size: 1 }
  // Everything east of the token is difficult.
  const difficult: string[] = []
  for (let c = 11; c < 30; c++) for (let r = 0; r < 30; r++) difficult.push(k(c, r))
  const r = reachableCells({ token, squares: 6, bounds, difficult })
  expect(r.cost.get(k(13, 10))).toBe(6)
  expect(r.cost.has(k(14, 10))).toBe(false)
  // West is open: full reach.
  expect(r.cost.get(k(4, 10))).toBe(6)
})

test('5-10-5: every second diagonal costs double', () => {
  const token = { col: 10, row: 10, size: 1 }
  const r = reachableCells({ token, squares: 6, bounds, rule: '5-10-5' })
  expect(r.cost.get(k(13, 13))).toBe(4) // 3 diagonals: 1 + 2 + 1
  expect(r.cost.get(k(14, 14))).toBe(6) // 4 diagonals: 1 + 2 + 1 + 2
  expect(r.cost.has(k(15, 15))).toBe(false)
})

test('a dead end gives no reach past the blocked pocket', () => {
  // A U-shaped pocket open to the west; token inside at 10,10. Walls: east column 12, top row 8, bottom row 12.
  const blocked = [
    ...wallColumn(12, 8, 12),
    ...[8, 9, 10, 11, 12].map((c) => k(c, 8)),
    ...[8, 9, 10, 11, 12].map((c) => k(c, 12)),
  ]
  const token = { col: 10, row: 10, size: 1 }
  const r = reachableCells({ token, squares: 4, bounds, blocked })
  expect(r.cost.has(k(13, 10))).toBe(false)
  expect(r.cost.has(k(10, 7))).toBe(false)
  // Leaving by the west side: out at column 7, then round the wall's end.
  expect(r.cost.has(k(7, 10))).toBe(true)
})

test('a Large token cannot squeeze through a 1-wide gap', () => {
  const blocked = [...wallColumn(12, 5, 15).filter((x) => x !== k(12, 12))]
  const medium = reachableCells({ token: { col: 10, row: 12, size: 1 }, squares: 6, bounds, blocked })
  const large = reachableCells({ token: { col: 10, row: 12, size: 2 }, squares: 6, bounds, blocked })
  expect(medium.cost.has(k(13, 12))).toBe(true)
  expect(large.cost.has(k(13, 12))).toBe(false)
})

test('allies can be passed through but not stopped on', () => {
  const token = { col: 10, row: 10, size: 1 }
  const r = reachableCells({ token, squares: 3, bounds, noStop: [k(11, 10)] })
  expect(r.cost.has(k(11, 10))).toBe(false)
  expect(r.cost.get(k(12, 10))).toBe(2)
})

test('big grid stays fast', () => {
  const big = { cols: 200, rows: 200 }
  const blocked: string[] = []
  for (let i = 0; i < 200; i += 3) blocked.push(k(100, i))
  const t0 = performance.now()
  const r = reachableCells({ token: { col: 90, row: 100, size: 1 }, squares: 12, bounds: big, blocked, rule: '5-10-5' })
  const ms = performance.now() - t0
  expect(r.cells.length).toBeGreaterThan(100)
  expect(ms).toBeLessThan(250)
})

// T-133 step 1: what stands in the way, and the fog clip.

const tok = (id: string, col: number, row: number, side: ObstacleToken['side'], extra: Partial<ObstacleToken> = {}): ObstacleToken => ({
  id, col, row, size: 1, side, ...extra,
})

test('blocking props block their whole footprint; difficult props cost double', () => {
  const mover = tok('me', 10, 10, 'party')
  const o = ringObstacles(mover, [
    mover,
    tok('wall', 12, 8, 'prop', { w: 1, h: 3, terrain: { blocks: true } }),
    tok('mud', 8, 10, 'prop', { w: 2, h: 1, terrain: { difficult: true } }),
    tok('barrel', 5, 5, 'prop', { terrain: { cover: 'half' } }),
    tok('chair', 6, 6, 'prop'),
  ])
  expect(o.blocked.sort()).toEqual([k(12, 10), k(12, 8), k(12, 9)])
  expect(o.difficult.sort()).toEqual([k(8, 10), k(9, 10)])
  expect(o.noStop).toEqual([])
})

test('allies are pass-only, enemies block, unknown creatures are pass-only', () => {
  const hero = tok('me', 10, 10, 'party')
  const others = [tok('ally', 11, 10, 'party'), tok('orc', 9, 10, 'foe'), tok('who', 10, 9, 'unknown'), tok('ogre', 12, 12, 'foe', { size: 2 })]
  const o = ringObstacles(hero, others)
  expect(o.noStop.sort()).toEqual([k(10, 9), k(11, 10)])
  expect(o.blocked.sort()).toEqual([k(12, 12), k(12, 13), k(13, 12), k(13, 13), k(9, 10)].sort())
  // An enemy moving sees it the other way round.
  const orc = ringObstacles(tok('orc', 9, 10, 'foe'), [hero, ...others])
  expect(orc.blocked.sort()).toEqual([k(10, 10), k(11, 10)])
  expect(orc.noStop.sort()).toEqual([k(10, 9), k(12, 12), k(12, 13), k(13, 12), k(13, 13)].sort())
})

test('a player reads sides from the live payload', () => {
  expect(playerSide({ controlledBy: 'u1', combat: null })).toBe('party')
  expect(playerSide({ controlledBy: null, combat: { hp: 10 } })).toBe('party')
  expect(playerSide({ controlledBy: null, combat: { hp: null } })).toBe('foe')
  expect(playerSide({ controlledBy: null, combat: {} })).toBe('foe')
  expect(playerSide({ controlledBy: null, combat: null })).toBe('unknown')
})

test('fog clip keeps only revealed cells', () => {
  const token = { col: 10, row: 10, size: 1 }
  const revealed = new Set<string>()
  for (let c = 8; c <= 10; c++) for (let r = 8; r <= 12; r++) revealed.add(k(c, r))
  const cells = drawnRingCells({ token, squares: 6, bounds, clip: revealed })
  expect(cells.length).toBe(revealed.size)
  expect(cells.every(([c, r]) => revealed.has(k(c, r)))).toBe(true)
  // No clip: the full ring.
  expect(drawnRingCells({ token, squares: 6, bounds }).length).toBe(13 * 13)
})
