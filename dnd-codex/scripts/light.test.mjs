import { test } from 'node:test'
import assert from 'node:assert/strict'
import { partySight } from '../src/lib/sight.ts'
import { parseSenses, withSenses } from '../src/lib/senses.ts'
import { darknessOf, glowCells, lightStep } from '../src/lib/light.ts'

// A 20 × 3 corridor, dark unless a test says otherwise. The hero stands at the left end.
const GRID = { cellPx: 100, offsetX: 0, offsetY: 0, show: true, color: '#000', light: 'dark', lighting: true }
const hero = (extra = {}) => ({ id: 'h', label: 'Hero', color: '#000', col: 0, row: 1, size: 1, controlledBy: 'u1', ...extra })
const see = (over = {}, token = {}) => partySight({ tokens: [hero(token)], grid: GRID, width: 2000, height: 300, ...over })
const lamp = (col, extra = {}) => ({ id: 'l' + col, col, row: 1.5, brightFt: 5, dimFt: 10, on: true, ...extra })

test('darkness comes from the slider, else from the ambient setting', () => {
  assert.equal(darknessOf({}), 0)
  assert.equal(darknessOf({ light: 'dim' }), 0.5)
  assert.equal(darknessOf({ light: 'dark', darkness: 0.3 }), 0.3)
  assert.equal(lightStep(0.3), 'dim')
})

test('in the dark a token sees only its own square', () => {
  assert.deepEqual([...see()], ['0,1'])
})

test('with dynamic lighting off, or a dim room, darkness changes nothing', () => {
  assert.equal(see({ grid: { ...GRID, lighting: false } }).size, 60)
  assert.equal(see({ grid: { ...GRID, light: 'dim' } }).size, 60)
})

test('a light shows its squares from across the dark, and only when on', () => {
  const s = see({ lights: [lamp(10.5)] })
  assert.ok(s.has('10,1') && s.has('12,1') && s.has('8,1'))
  assert.ok(!s.has('13,1') && !s.has('5,1'))
  assert.equal(see({ lights: [lamp(10.5, { on: false })] }).size, 1)
})

test('a wall stops a light', () => {
  const s = see({ lights: [lamp(10.5)], walls: [{ id: 'w', a: [10, 0], b: [10, 3] }] })
  assert.equal(s.size, 1)
  assert.ok(!glowCells(lamp(10.5), [[10, 0, 10, 3]], { minX: 0, minY: 0, maxX: 20, maxY: 3 }).includes('9,1'))
})

test('a carried light moves with its token; a hidden token carries none', () => {
  assert.ok(see({}, { light: { brightFt: 5, dimFt: 10 } }).has('2,1'))
  const foe = { id: 'f', label: 'F', color: '#000', col: 8, row: 1, size: 1, light: { brightFt: 5, dimFt: 5 } }
  assert.ok(see({ tokens: [hero(), foe] }).has('8,1'))
  assert.ok(!see({ tokens: [hero(), { ...foe, hidden: true }] }).has('8,1'))
})

test('darkvision and blindsight reach their range in the dark', () => {
  for (const vision of [{ darkvisionFt: 30 }, { blindsightFt: 30 }]) {
    const s = see({}, { vision })
    assert.ok(s.has('6,1') && !s.has('7,1'), JSON.stringify(vision))
  }
})

test('magical darkness beats darkvision and lamps, not devil’s sight or truesight', () => {
  const lights = [lamp(4.5, { dimFt: 20 }), lamp(4.5, { id: 'm', kind: 'darkness', brightFt: 5, dimFt: 5 })]
  assert.ok(!see({ lights }, { vision: { darkvisionFt: 60 } }).has('4,1'))
  assert.ok(see({ lights }, { vision: { devilsSightFt: 60 } }).has('4,1'))
  assert.ok(see({ lights }, { vision: { truesightFt: 60 } }).has('4,1'))
})

test('a token that gives no sight reveals nothing', () => {
  assert.equal(see({ lights: [lamp(1.5)] }, { vision: { sees: false } }).size, 0)
})

test('1,000 walls and 30 lights stay quick', () => {
  const walls = Array.from({ length: 1000 }, (_, i) => ({ id: 'w' + i, a: [(i % 50) * 2, Math.floor(i / 50) * 2], b: [(i % 50) * 2 + 1, Math.floor(i / 50) * 2] }))
  const lights = Array.from({ length: 30 }, (_, i) => lamp(3.5 + i * 3, { row: 5.5, dimFt: 40 }))
  const t0 = performance.now()
  see({ walls, lights, width: 10000, height: 4000 })
  assert.ok(performance.now() - t0 < 4000)
})

test('senses are read from sheet text, and the DM override wins', () => {
  assert.deepEqual(parseSenses('Darkvision 60 ft., passive Perception 12'), { darkvisionFt: 60 })
  assert.deepEqual(parseSenses("blindsight 10 ft., truesight 120 ft., Devil's Sight"), { blindsightFt: 10, truesightFt: 120, devilsSightFt: 120 })
  const npcs = [{ id: 'n', statBlockData: { senses: 'darkvision 60 ft.' } }]
  const pcs = [{ title: 'Vara', characterData: { senses: 'Darkvision 120 ft.' } }]
  const [a, b, c] = withSenses([hero({ npcId: 'n' }), hero({ label: 'vara' }), hero({ npcId: 'n', vision: { darkvisionFt: 0 } })], npcs, pcs)
  assert.equal(a.vision.darkvisionFt, 60)
  assert.equal(b.vision.darkvisionFt, 120)
  assert.equal(c.vision.darkvisionFt, 0)
})
