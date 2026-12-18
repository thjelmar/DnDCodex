import { test } from 'node:test'
import assert from 'node:assert/strict'
import { sightBlockers, visibilityPolygon, inPolygon, tokenSight, partySight, addSeen, sightFor, mapBounds } from '../src/lib/sight.ts'
import { setPieceType } from '../src/lib/wallEdit.ts'

// A 10 × 6 map split by a wall at x = 5, with a one-square doorway from y = 2 to 3.
const BOUNDS = { minX: 0, minY: 0, maxX: 10, maxY: 6 }
const GRID = { cellPx: 100, offsetX: 0, offsetY: 0, show: true, color: '#000' }
const W = (id, a, b, kind) => ({ id, a, b, ...(kind ? { kind } : {}) })
const D = (extra = {}) => ({ id: 'd', a: [5, 2], b: [5, 3], open: false, ...extra })
const split = [W('top', [5, 0], [5, 2]), W('bottom', [5, 3], [5, 6])]
const under = [W('full', [5, 0], [5, 6])] // an imported wall that runs under the door
const hero = { id: 'h', label: 'Hero', color: '#000', col: 2, row: 2, size: 1, controlledBy: 'u1' }
const see = (walls, doors, t = hero) => new Set(tokenSight(t, sightBlockers(walls, doors), BOUNDS))
const beyond = (cells) => [...cells].filter((k) => Number(k.split(',')[0]) >= 5)

test('an empty room is seen whole', () => {
  assert.equal(see([], []).size, 60)
})

test('a closed door blocks everything beyond the wall', () => {
  const s = see(split, [D()])
  assert.deepEqual(beyond(s), [])
  assert.equal(s.size, 30)
})

test('an open door shows through the doorway but not round the corners', () => {
  const s = see(split, [D({ open: true })])
  assert.ok(s.has('7,2'))
  assert.ok(!s.has('6,0'))
  assert.ok(!s.has('6,5'))
})

test('an open door cuts its opening out of a wall running underneath', () => {
  assert.ok(see(under, [D({ open: true })]).has('7,2'))
  assert.deepEqual(beyond(see(under, [D()])), [])
})

test('a locked or secret door blocks, open or not', () => {
  for (const extra of [{ locked: true, open: true }, { secret: true, open: true }, { locked: true }, { secret: true }]) {
    assert.deepEqual(beyond(see(under, [D(extra)])), [], JSON.stringify(extra))
  }
})

test('a window lets sight through, also over a wall underneath', () => {
  assert.ok(see([...split, W('win', [5, 2], [5, 3], 'window')], []).has('7,2'))
  assert.ok(see([...under, W('win', [5, 2], [5, 3], 'window')], []).has('7,2'))
})

test('an imported door set to window in the editor lets sight through', () => {
  const data = setPieceType({ walls: under, wallDoors: [D()], lights: [] }, 'd', 'window')
  assert.ok(see(data.walls, data.wallDoors).has('7,2'))
})

test('a wall the door only crosses is left alone', () => {
  const across = W('x', [4, 2.5], [6, 2.5])
  assert.equal(sightBlockers([across], [D({ open: true })]).length, 1)
})

test('walls that run past the map edge or cross each other still block', () => {
  assert.deepEqual(beyond(see([W('long', [5, -3], [5, 9])], [])), [])
  const poly = visibilityPolygon([2.5, 2.5], [[1, 0.5, 8, 5.5], [1, 5.5, 8, 0.5]], BOUNDS)
  assert.ok(inPolygon(poly, 2.5, 2.6))
  assert.ok(!inPolygon(poly, 8.5, 3))
})

test('a token standing on a wall line still sees one side', () => {
  const poly = visibilityPolygon([5, 1], sightBlockers(under, []), BOUNDS)
  assert.notEqual(inPolygon(poly, 2, 1), inPolygon(poly, 8, 1))
})

test('only party tokens give sight, and their union counts', () => {
  const scene = { walls: under, wallDoors: [], grid: GRID, width: 1000, height: 600 }
  const other = { ...hero, id: 'o', col: 7, controlledBy: null, kind: 'character' }
  const goblin = { ...hero, id: 'g', col: 7, controlledBy: null, kind: 'enemy' }
  assert.equal(partySight({ ...scene, tokens: [hero] }).size, 30)
  assert.equal(partySight({ ...scene, tokens: [hero, goblin] }).size, 30)
  assert.equal(partySight({ ...scene, tokens: [hero, other] }).size, 60)
  assert.equal(partySight({ ...scene, tokens: [{ ...hero, hidden: true }] }).size, 0)
})

test('seen cells are added and never removed; paused or off adds nothing', () => {
  const fog = { enabled: true, auto: true, revealed: ['9,9'] }
  assert.deepEqual(addSeen(fog, new Set(['1,1'])).revealed, ['9,9', '1,1'])
  assert.equal(addSeen(fog, new Set(['9,9'])), fog)
  assert.equal(addSeen({ ...fog, paused: true }, new Set(['1,1'])).revealed.length, 1)
  assert.equal(sightFor({ tokens: [], grid: GRID, width: 100, height: 100 }, { ...fog, auto: false }), null)
  assert.equal(sightFor({ tokens: [], grid: GRID, width: 100, height: 100 }, { ...fog, enabled: false }), null)
})

test('map bounds cover whole cells when the grid is offset', () => {
  assert.deepEqual(mapBounds({ ...GRID, offsetX: 50, offsetY: 20 }, 1000, 600), { minX: -1, minY: -1, maxX: 10, maxY: 6 })
})

test('timing: 1,000 wall pieces on a 40 × 30 map stay quick enough to drag', () => {
  let seed = 1
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  const walls = Array.from({ length: 1000 }, (_, i) => {
    const x = Math.floor(rnd() * 80) / 2
    const y = Math.floor(rnd() * 60) / 2
    return W(`w${i}`, [x, y], rnd() < 0.5 ? [x + 0.5, y] : [x, y + 0.5])
  })
  const segs = sightBlockers(walls, [])
  const bounds = { minX: 0, minY: 0, maxX: 40, maxY: 30 }
  const t0 = performance.now()
  tokenSight({ col: 20, row: 15, size: 1 }, segs, bounds)
  const ms = performance.now() - t0
  console.log(`one token, 1,000 walls: ${ms.toFixed(0)} ms`)
  assert.ok(ms < 400, `${ms} ms`)
})
