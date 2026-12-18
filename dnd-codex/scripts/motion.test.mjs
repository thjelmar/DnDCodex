import { test } from 'node:test'
import assert from 'node:assert/strict'
import { flickerAt } from '../src/lib/flicker.ts'
import { liveLightingOf, liveTokenLighting } from '../src/lib/liveLighting.ts'

const GRID = { cellPx: 100, offsetX: 0, offsetY: 0, show: true, color: '#000', light: 'dark', lighting: true }

test('a flame stays within a few percent of its size and never goes out', () => {
  for (let t = 0; t < 60_000; t += 75)
    for (const seed of [0, 1, 7]) {
      const f = flickerAt(t, seed)
      assert.ok(f.radius >= 0.96 && f.radius <= 1.04, `radius ${f.radius}`)
      assert.ok(f.strength >= 0.5 && f.strength <= 1, `strength ${f.strength}`)
    }
})

test('the flicker flag travels with lights and carried torches, in the JSON already sent', () => {
  const lights = [{ id: 'a', col: 1.5, row: 1.5, brightFt: 20, dimFt: 40, on: true, flicker: true }]
  assert.equal(liveLightingOf({ sceneId: 's', grid: GRID, lights }).lights[0].flicker, true)
  const token = { id: 't', col: 1, row: 1, size: 1, kind: 'character', light: { brightFt: 20, dimFt: 40, flicker: true } }
  assert.equal(liveTokenLighting(token, GRID).light.flicker, true)
})
