import { test } from 'node:test'
import assert from 'node:assert/strict'
import { LIVE_DRAWINGS_MAX_CHARS, MAX_STROKE_POINTS, drawingPath, hitDrawing, liveDrawingsOf, makeDrawing, simplify } from '../src/lib/drawings.ts'

const grid = { cellPx: 100, offsetX: 20, offsetY: 10, show: true, color: '#000' }
const style = { color: '#ef4444', width: 0.06 }
// Board px for a point given in grid cells.
const px = (x, y) => [20 + x * 100, 10 + y * 100]
const make = (shape, cells) => makeDrawing('id', shape, cells.map(([x, y]) => px(x, y)), style, grid)

test('a drawing is stored in grid cells, so a grid re-align carries it along', () => {
  const d = make('line', [[1, 1], [3, 2]])
  assert.deepEqual(d.pts, [[1, 1], [3, 2]])
  assert.match(drawingPath(d, grid), /^M120 110L320 210$/)
  assert.match(drawingPath(d, { ...grid, offsetX: 0, offsetY: 0, cellPx: 50 }), /^M50 50L150 100$/)
})

test('a tap or a tiny wiggle makes no drawing', () => {
  assert.equal(make('pen', [[1, 1]]), null)
  assert.equal(make('line', [[1, 1], [1.02, 1.02]]), null)
  assert.equal(make('circle', [[1, 1], [1.01, 1]]), null)
})

test('a shape keeps only where the drag started and ended', () => {
  assert.deepEqual(make('rect', [[1, 1], [2, 5], [4, 3]]).pts, [[1, 1], [4, 3]])
})

test('a freehand stroke is thinned, and never keeps more than the point limit', () => {
  const straight = Array.from({ length: 50 }, (_, i) => [i / 10, 1])
  assert.equal(make('pen', straight).pts.length, 2)
  const jagged = Array.from({ length: 3000 }, (_, i) => [i / 100, i % 2])
  const d = make('pen', jagged)
  assert.ok(d.pts.length <= MAX_STROKE_POINTS)
  assert.deepEqual(d.pts.at(-1), [29.99, 1])
})

test('simplify keeps corners', () => {
  assert.deepEqual(simplify([[0, 0], [1, 0], [2, 0], [2, 1], [2, 2]], 0.01), [[0, 0], [2, 0], [2, 2]])
})

test('the arrow head is part of the path', () => {
  const path = drawingPath(make('arrow', [[0, 0], [2, 0]]), grid)
  assert.equal(path.split('M').length - 1, 2)
})

test('the eraser hits a stroke, but not the empty middle of a shape', () => {
  assert.ok(hitDrawing(make('line', [[0, 0], [4, 0]]), 2, 0.2, 0.25))
  assert.ok(!hitDrawing(make('line', [[0, 0], [4, 0]]), 2, 1, 0.25))
  const rect = make('rect', [[0, 0], [4, 4]])
  assert.ok(hitDrawing(rect, 4, 2, 0.25))
  assert.ok(!hitDrawing(rect, 2, 2, 0.25))
  const circle = make('circle', [[3, 3], [5, 3]])
  assert.ok(hitDrawing(circle, 3, 1, 0.25))
  assert.ok(!hitDrawing(circle, 3, 3, 0.25))
})

test('players get no drawing that lies wholly on covered squares', () => {
  const hidden = { ...make('line', [[6, 6], [8, 6]]), id: 'hidden' }
  const crossing = { ...make('line', [[0.5, 0.5], [8, 0.5]]), id: 'crossing' }
  // Both ends covered, but the line runs through the revealed square.
  const through = { ...make('line', [[-2, 0.5], [4, 0.5]]), id: 'through' }
  const fog = { enabled: true, revealed: ['1,0'] }
  assert.deepEqual(liveDrawingsOf([hidden, crossing, through], fog).map((d) => d.id), ['crossing', 'through'])
  assert.equal(liveDrawingsOf([hidden], fog), null)
  assert.equal(liveDrawingsOf([hidden], { enabled: false, revealed: [] }).length, 1)
  assert.equal(liveDrawingsOf([], null), null)
})

test('the live copy is capped, keeping the newest drawings', () => {
  const jagged = Array.from({ length: 400 }, (_, i) => [i / 7, (i % 2) * 3])
  const many = Array.from({ length: 200 }, (_, i) => ({ ...make('pen', jagged), id: `d${i}` }))
  const sent = liveDrawingsOf(many, null)
  assert.ok(JSON.stringify(sent).length <= LIVE_DRAWINGS_MAX_CHARS)
  assert.equal(sent.at(-1).id, 'd199')
  assert.ok(sent.length < many.length)
})
