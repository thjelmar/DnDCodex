import { test } from 'node:test'
import assert from 'node:assert/strict'
import { clipToExplored, exploredOf, liveLightingOf, liveTokenLighting, playerLighting } from '../src/lib/liveLighting.ts'

// Two rooms side by side, split at x = 5. Only the left one has been explored.
const GRID = { cellPx: 100, offsetX: 0, offsetY: 0, show: true, color: '#000', light: 'dark', lighting: true }
const explored = []
for (let c = 0; c < 5; c++) for (let r = 0; r < 4; r++) explored.push(`${c},${r}`)
const W = (id, a, b, kind) => ({ id, a, b, ...(kind ? { kind } : {}) })
const scene = (over = {}) => ({
  sceneId: 's',
  grid: GRID,
  fog: { enabled: true, revealed: explored },
  walls: [W('top', [0, 0], [10, 0]), W('far', [8, 0], [8, 4])],
  wallDoors: [
    { id: 'secret-door', a: [5, 1], b: [5, 2], open: true, secret: true },
    { id: 'far-door', a: [8, 1], b: [8, 2], open: false },
  ],
  lights: [
    { id: 'near', col: 2.5, row: 2.5, brightFt: 20, dimFt: 40, on: true },
    { id: 'off', col: 1.5, row: 1.5, brightFt: 20, dimFt: 40, on: false },
    { id: 'far', col: 9.5, row: 2.5, brightFt: 20, dimFt: 40, on: true },
  ],
  ...over,
})

test('players get nothing with dynamic lighting off', () => {
  assert.equal(liveLightingOf(scene({ grid: { ...GRID, lighting: false } })), null)
})

test('walls are clipped to the explored area, and unexplored rooms never travel', () => {
  const { walls } = liveLightingOf(scene())
  assert.ok(walls.every((w) => Math.max(w[0], w[2]) <= 6), JSON.stringify(walls))
  assert.ok(walls.some((w) => w[1] === 0 && w[3] === 0 && w[2] >= 5))
})

test('a secret door is a plain piece of wall, and nothing carries an id', () => {
  const out = liveLightingOf(scene())
  assert.ok(out.walls.some((w) => w[0] === 5 && w[1] === 1 && w[2] === 5 && w[3] === 2))
  assert.ok(out.walls.every((w) => Array.isArray(w) && w.length === 4 && w.every(Number.isFinite)))
  const text = JSON.stringify(out)
  for (const word of ['secret', 'door', 'near', 'open', '"id"']) assert.ok(!text.includes(word), word)
})

test('only lights that are on, in or next to the explored area', () => {
  const { lights } = liveLightingOf(scene())
  assert.deepEqual(lights.map((l) => [l.col, l.row]), [[2.5, 2.5]])
})

test('without fog the whole map is shown, so all walls go', () => {
  const { walls, lights } = liveLightingOf(scene({ fog: null }))
  assert.ok(walls.some((w) => w[0] === 8))
  assert.equal(lights.length, 2)
})

test('a wall through unexplored squares keeps only its explored ends', () => {
  assert.deepEqual(clipToExplored([-0, 2.5, 10, 2.5], new Set(['0,2', '9,2'])), [[0, 2.5, 1, 2.5], [9, 2.5, 10, 2.5]])
})

const tok = (id, col, extra = {}) => ({ id, label: id, color: '#000', col, row: 1, size: 1, ...extra })

test('senses travel for party tokens only, and only the known ones', () => {
  const hero = tok('h', 1, { controlledBy: 'u', vision: { darkvisionFt: 60, note: 'dm secret' }, light: { brightFt: 20, dimFt: 40 } })
  assert.deepEqual(liveTokenLighting(hero, GRID), { light: { brightFt: 20, dimFt: 40 }, vision: { darkvisionFt: 60 } })
  assert.deepEqual(liveTokenLighting(tok('g', 2, { kind: 'enemy', vision: { darkvisionFt: 60 } }), GRID), {})
  assert.deepEqual(liveTokenLighting(hero, { ...GRID, lighting: false }), {})
})

test('a player sees from their own token: a monster only a friend can see is left off their board', () => {
  const tokens = [
    tok('me', 0, { vision: {} }),
    tok('friend', 4, { vision: { darkvisionFt: 30 } }),
    tok('goblin', 8, {}),
  ]
  const room = { grid: GRID, width: 2000, height: 400, fog: null }
  const lighting = { sceneId: 's', walls: [], lights: [] }
  const ids = (own) => playerLighting(room, lighting, tokens, new Set(own)).visible.map((t) => t.id)
  assert.deepEqual(ids(['me']), ['me', 'friend'])
  assert.deepEqual(ids(['friend']), ['me', 'friend', 'goblin'])
  assert.deepEqual(ids([]), ['me', 'friend', 'goblin'])
})

test('without fog, a party token limits what travels: far walls, lights and doors stay home', async () => {
  const { liveDoorsOf } = await import('../src/lib/liveDoors.ts')
  const hero = { id: 'h', label: 'h', color: '#000', col: 1, row: 1, size: 1, kind: 'character', vision: { sees: true } }
  const s = scene({ fog: null, tokens: [hero], width: 1000, height: 400, lights: [{ id: 'n', col: 2.5, row: 2.5, brightFt: 20, dimFt: 40, on: true }, { id: 'f', col: 9.5, row: 2.5, brightFt: 5, dimFt: 10, on: true }] })
  // A wall right around the left room, so the party cannot see the right one.
  s.walls.push(W('split', [5, 0], [5, 4]))
  const out = liveLightingOf(s)
  assert.ok(out.walls.every((w) => Math.max(w[0], w[2]) <= 6), JSON.stringify(out.walls))
  assert.ok(!out.lights.some((l) => l.col > 6))
  assert.ok(out.lights.some((l) => l.col === 2.5))
  const art = { img: 'x', frames: 1 }
  const doors = [{ id: 'near', a: [2, 3], b: [3, 3], open: false, anim: art }, { id: 'far', a: [8, 1], b: [8, 2], open: false, anim: art }]
  assert.deepEqual(liveDoorsOf(doors, exploredOf(s)?.seen)?.map((d) => d.id), ['near'])
  assert.equal(liveDoorsOf(doors)?.length, 2)
})
