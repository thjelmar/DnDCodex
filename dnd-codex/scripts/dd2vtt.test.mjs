import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  parseDd2vtt, describeDd2vtt, dd2vttSizeCheck, lightColor, segmentTouchesMap, base64ToBlob,
  DD2VTT_WARN_BYTES, DD2VTT_MAX_BYTES,
} from '../src/lib/dd2vtt.ts'

// A 1x1 PNG.
const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=='

/** A small file shaped like a real export: 11 by 8 cells, 100 pixels per cell. */
function sample(over = {}) {
  return {
    format: 0.3,
    resolution: { map_origin: { x: 0, y: 0 }, map_size: { x: 11, y: 8 }, pixels_per_grid: 100 },
    line_of_sight: [
      [{ x: 1, y: 1 }, { x: 5, y: 1 }, { x: 5, y: 4 }],
      // A closed box that sits past the map edge on every side: all four pieces are outside.
      [{ x: -1, y: -1 }, { x: 12, y: -1 }, { x: 12, y: 9 }, { x: -1, y: 9 }, { x: -1, y: -1 }],
      // Crosses the edge: kept.
      [{ x: -2, y: 3 }, { x: 4, y: 3 }],
    ],
    objects_line_of_sight: [],
    portals: [{ position: { x: 3, y: 1 }, bounds: [{ x: 2.5, y: 1 }, { x: 3.5, y: 1 }], rotation: 0, closed: true, freestanding: false }],
    lights: [{ position: { x: 2, y: 2 }, range: 8, intensity: 0.5, color: 'ffeccd8b', shadows: true }],
    environment: { baked_lighting: true, ambient_light: 'ffffffff' },
    image: PNG,
    ...over,
  }
}
const parse = (o) => parseDd2vtt(JSON.stringify(o))

test('reads size, picture, walls, doors and lights', () => {
  const r = parse(sample())
  assert.equal(r.ok, true)
  const m = r.map
  assert.equal(m.cols, 11)
  assert.equal(m.rows, 8)
  assert.equal(m.pixelsPerGrid, 100)
  assert.equal(m.imageMime, 'image/png')
  assert.equal(m.bakedLighting, true)
  assert.equal(m.walls.length, 3) // 2 pieces + 1 crossing the edge
  assert.equal(m.wallLines, 2)
  assert.deepEqual(m.walls[0].a, [1, 1])
  assert.deepEqual(m.wallDoors.map((d) => [d.a, d.b, d.open]), [[[2.5, 1], [3.5, 1], false]])
  assert.equal(m.lights.length, 1)
})

test('walls entirely outside the map are dropped, and the drop is reported', () => {
  const r = parse(sample())
  assert.ok(r.map.warnings.some((w) => /outside the map/.test(w)))
  for (const w of r.map.walls) assert.ok(segmentTouchesMap({ x: w.a[0], y: w.a[1] }, { x: w.b[0], y: w.b[1] }, 11, 8))
})

test('a wall that crosses the edge is kept', () => {
  assert.equal(segmentTouchesMap({ x: -2, y: 3 }, { x: 4, y: 3 }, 11, 8), true)
  assert.equal(segmentTouchesMap({ x: -1, y: -1 }, { x: 12, y: -1 }, 11, 8), false)
  assert.equal(segmentTouchesMap({ x: -1, y: 4 }, { x: -1, y: 6 }, 11, 8), false)
  // A diagonal that clips the corner.
  assert.equal(segmentTouchesMap({ x: -1, y: 1 }, { x: 1, y: -1 }, 11, 8), true)
})

test('imported lights are off, with range turned into feet and color into css hex', () => {
  const l = parse(sample()).map.lights[0]
  assert.equal(l.on, false)
  assert.equal(l.dimFt, 40)
  assert.equal(l.brightFt, 20)
  assert.equal(l.color, '#eccd8b')
  assert.equal(l.col, 2)
  assert.equal(l.row, 2)
})

test('light colors: alpha first, plain six digits, and junk', () => {
  assert.equal(lightColor('ffeccd8b'), '#eccd8b')
  assert.equal(lightColor('#AABBCC'), '#aabbcc')
  assert.equal(lightColor('nope'), null)
  assert.equal(lightColor(5), null)
})

test('an image-only file imports', () => {
  const r = parse({ format: 0.3, resolution: sample().resolution, image: PNG })
  assert.equal(r.ok, true)
  assert.equal(r.map.walls.length + r.map.wallDoors.length + r.map.lights.length, 0)
  assert.match(describeDd2vtt(r.map), /Image only: no walls, doors or lights/)
})

test('empty or wrong-typed lists are tolerated', () => {
  const r = parse(sample({ line_of_sight: 'x', portals: null, lights: {}, objects_line_of_sight: [[], 4, [{ x: 1 }]] }))
  assert.equal(r.ok, true)
  assert.equal(r.map.walls.length, 0)
})

test('the summary counts wall lines, doors and lights', () => {
  assert.equal(describeDd2vtt(parse(sample()).map), 'Map 11 × 8 squares. 2 wall lines, 1 door, 1 light.')
})

test('map_origin shifts every coordinate', () => {
  const s = sample()
  s.resolution.map_origin = { x: 1, y: 1 }
  const m = parse(s).map
  assert.deepEqual(m.walls[0].a, [0, 0])
  assert.equal(m.lights[0].col, 1)
})

test('a door without end points is built from its position and rotation', () => {
  const m = parse(sample({ portals: [{ position: { x: 4, y: 4 }, rotation: Math.PI / 2, closed: false }] })).map
  assert.equal(m.wallDoors[0].open, true)
  assert.deepEqual(m.wallDoors[0].a.map((n) => Math.round(n * 10) / 10), [4, 3.5])
})

test('unknown keys are ignored', () => {
  assert.equal(parse(sample({ future_thing: [1, 2, 3] })).ok, true)
})

test('bad files give plain errors and never throw', () => {
  const cases = [
    '', 'not json', '[]', 'null', '42',
    JSON.stringify({}),
    JSON.stringify({ format: 'x', resolution: sample().resolution, image: PNG }),
    JSON.stringify({ format: 0.3, image: PNG }),
    JSON.stringify({ format: 0.3, resolution: { map_size: { x: 0, y: 5 }, pixels_per_grid: 100 }, image: PNG }),
    JSON.stringify({ format: 0.3, resolution: { map_size: { x: 5, y: 5 }, pixels_per_grid: -1 }, image: PNG }),
    JSON.stringify({ format: 0.3, resolution: sample().resolution }),
    JSON.stringify({ format: 0.3, resolution: sample().resolution, image: 'AAAA' }),
    JSON.stringify({ format: 0.3, resolution: sample().resolution, image: 12 }),
  ]
  for (const c of cases) {
    const r = parseDd2vtt(c)
    assert.equal(r.ok, false, c.slice(0, 40))
    assert.ok(r.error.length > 10 && !/undefined|TypeError|JSON/.test(r.error), r.error)
  }
})

test('a data: prefix on the picture is accepted', () => {
  assert.equal(parse(sample({ image: `data:image/png;base64,${PNG}` })).ok, true)
})

test('file size limits: warn above 25 MB, refuse above 60 MB', () => {
  assert.equal(dd2vttSizeCheck(5 * 1024 * 1024), 'ok')
  assert.equal(dd2vttSizeCheck(DD2VTT_WARN_BYTES), 'ok')
  assert.equal(dd2vttSizeCheck(DD2VTT_WARN_BYTES + 1), 'warn')
  assert.equal(dd2vttSizeCheck(DD2VTT_MAX_BYTES), 'warn')
  assert.equal(dd2vttSizeCheck(DD2VTT_MAX_BYTES + 1), 'refuse')
})

test('base64ToBlob keeps every byte, across slices', async () => {
  const bytes = new Uint8Array(3_000_000).map((_, i) => (i * 7) % 256)
  const b64 = Buffer.from(bytes).toString('base64')
  const blob = base64ToBlob(b64, 'image/png')
  assert.equal(blob.size, bytes.length)
  assert.equal(blob.type, 'image/png')
  assert.deepEqual(new Uint8Array(await blob.arrayBuffer()), bytes)
})
