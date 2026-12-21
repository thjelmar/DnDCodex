import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  parseDd2vtt, describeDd2vtt, straighten, MAX_WALL_PIECES, dd2vttSizeCheck, lightColor, segmentTouchesMap, base64ToBlob,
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

// ---- Animated doors (T-251) ------------------------------------------------------------

const HASH = 'sha256:abc'
/** The sample's one door, made animated: portal `animated_door_id` "1" plus an `animated_doors` block. */
function animated(over = {}, instOver = {}) {
  const s = sample()
  s.portals[0] = { ...s.portals[0], animated: true, animated_door_id: '1' }
  s.animated_doors = {
    schema_version: 10,
    exporter: { id: 'AnimatedDoors', version: '1.0.6' },
    assets: { [HASH]: { mime_type: 'image/png', width: 256, height: 96, image: PNG } },
    instances: {
      1: {
        source: 'portal', animated: true, bounds: [{ x: 2.5, y: 1 }, { x: 3.5, y: 1 }], asset: HASH, hinge_bound_index: 0,
        animation: { type: 'swing', double: false, direction: 1 }, swing_degrees: 90,
        transform: { origin: { x: 2.5, y: 1.1875 }, axis_x: { x: 1, y: 0 }, axis_y: { x: 0, y: -0.375 } },
        targets: { foundry: { animation: { duration: 500 } } },
        ...instOver,
      },
    },
    ...over,
  }
  return s
}

test('an animated door keeps its picture, placement and swing', () => {
  const r = parse(animated())
  assert.equal(r.ok, true)
  const a = r.map.wallDoors[0].anim
  assert.ok(a)
  assert.equal(a.img, `data:image/png;base64,${PNG}`)
  assert.deepEqual(a.origin, [2.5, 1.1875])
  assert.deepEqual(a.axisX, [1, 0])
  assert.deepEqual(a.axisY, [0, -0.375])
  assert.equal(a.hinge, 'a')
  assert.equal(a.swing, 90)
  assert.equal(a.dir, 1)
  assert.equal(a.double, undefined)
  assert.equal(a.ms, 500)
  assert.equal(r.map.animatedDoors, 1)
})

test('the hinge is the door end the file names, and a double door and a reverse swing are kept', () => {
  const r = parse(animated({}, { hinge_bound_index: 1, animation: { type: 'swing', double: true, direction: -1 } }))
  const a = r.map.wallDoors[0].anim
  assert.equal(a.hinge, 'b')
  assert.equal(a.double, true)
  assert.equal(a.dir, -1)
})

test('the duration defaults to 750 ms when the file has none', () => {
  const r = parse(animated({}, { targets: undefined }))
  assert.equal(r.map.wallDoors[0].anim.ms, 750)
})

test('picture placement moves with the map origin like the walls do', () => {
  const s = animated()
  s.resolution.map_origin = { x: 1, y: 1 }
  const r = parse(s)
  assert.deepEqual(r.map.wallDoors[0].anim.origin, [1.5, 0.1875])
  assert.deepEqual(r.map.wallDoors[0].anim.axisX, [1, 0])
})

test('a file without animated_doors imports exactly as before', () => {
  const r = parse(sample())
  assert.equal(r.map.wallDoors[0].anim, undefined)
  assert.equal(r.map.animatedDoors, 0)
  assert.equal(describeDd2vtt(r.map), 'Map 11 × 8 squares. 2 wall lines, 1 door, 1 light.')
})

test('level_name, bottom and top are ignored', () => {
  const r = parse({ ...sample(), level_name: 'Ground', bottom: 0, top: 0 })
  assert.equal(r.ok, true)
})

test('missing or unknown parts leave a plain door and never crash', () => {
  const cases = [
    animated({ instances: {} }),
    animated({ instances: null }),
    animated({ assets: {} }),
    animated({ assets: null }),
    animated({}, { asset: 'sha256:nope' }),
    animated({}, { transform: undefined }),
    animated({}, { transform: { origin: { x: 'a', y: 1 }, axis_x: { x: 1, y: 0 }, axis_y: { x: 0, y: 1 } } }),
    animated({}, { animation: undefined, swing_degrees: undefined }),
    { ...animated(), animated_doors: 'nope' },
    { ...animated(), animated_doors: [] },
  ]
  for (const c of cases) {
    const r = parse(c)
    assert.equal(r.ok, true)
    assert.equal(r.map.wallDoors.length, 1)
    // A door with only the swing missing may keep the picture; the rest lose it. Neither crashes.
    assert.ok(r.map.wallDoors[0].anim === undefined || typeof r.map.wallDoors[0].anim.img === 'string')
  }
  assert.equal(parse(animated({ instances: {} })).map.wallDoors[0].anim, undefined)
  assert.equal(parse(animated({}, { asset: 'sha256:nope' })).map.wallDoors[0].anim, undefined)
})

test('a missing swing falls back to 90 degrees clockwise', () => {
  const a = parse(animated({}, { animation: undefined, swing_degrees: undefined })).map.wallDoors[0].anim
  assert.equal(a.swing, 90)
  assert.equal(a.dir, 1)
})

test('a swing outside 0 to 180 degrees is clamped', () => {
  assert.equal(parse(animated({}, { swing_degrees: 500 })).map.wallDoors[0].anim.swing, 180)
  assert.equal(parse(animated({}, { swing_degrees: -3 })).map.wallDoors[0].anim.swing, 0)
})

test('a bad or oversized picture is skipped with a warning', () => {
  const big = 'iVBORw0KGgo' + 'A'.repeat(300_000)
  for (const image of [big, 'not an image', '', 42]) {
    const s = animated({ assets: { [HASH]: { mime_type: 'image/png', width: 8, height: 8, image } } })
    const r = parse(s)
    assert.equal(r.ok, true)
    assert.equal(r.map.wallDoors[0].anim, undefined)
    assert.equal(r.map.animatedDoors, 0)
    assert.match(r.map.warnings.join(' '), /animated door/)
  }
})

test('an SVG picture is refused', () => {
  const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>').toString('base64')
  const r = parse(animated({ assets: { [HASH]: { image: svg } } }))
  assert.equal(r.map.wallDoors[0].anim, undefined)
})

test('the total size of door pictures is capped', () => {
  const s = sample()
  const png = 'iVBORw0KGgo' + 'A'.repeat(100_000)
  s.portals = []
  s.animated_doors = { assets: { [HASH]: { image: png } }, instances: {} }
  for (let i = 1; i <= 30; i++) {
    s.portals.push({ position: { x: 3, y: 1 }, bounds: [{ x: 2.5, y: 1 }, { x: 3.5, y: 1 }], closed: true, animated: true, animated_door_id: String(i) })
    s.animated_doors.instances[i] = {
      asset: HASH, hinge_bound_index: 0, swing_degrees: 90, animation: { direction: 1 },
      transform: { origin: { x: 2.5, y: 1.2 }, axis_x: { x: 1, y: 0 }, axis_y: { x: 0, y: -0.4 } },
    }
  }
  const r = parse(s)
  assert.ok(r.map.animatedDoors > 0 && r.map.animatedDoors < 30)
  assert.equal(r.map.wallDoors.length, 30)
  assert.match(r.map.warnings.join(' '), /too many|too large|skipped/i)
})

test('the summary counts animated doors', () => {
  const r = parse(animated())
  assert.equal(describeDd2vtt(r.map), 'Map 11 × 8 squares. 2 wall lines, 1 door (1 animated), 1 light.')
})

test('a straight run drawn in tiny steps becomes one wall piece', () => {
  assert.deepEqual(straighten([{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 2, y: 0 }, { x: 2, y: 3 }]), [{ x: 0, y: 0 }, { x: 2, y: 0 }, { x: 2, y: 3 }])
  // A wall that doubles back is kept as two pieces.
  assert.equal(straighten([{ x: 0, y: 0 }, { x: 2, y: 0 }, { x: 1, y: 0 }]).length, 3)
})

test('a huge map is trimmed to the wall limit, and the DM is told', () => {
  const lines = []
  for (let i = 0; i < 1500; i++) {
    // 10 zig-zag pieces each, so nothing can be merged: 15,000 pieces.
    const line = []
    for (let j = 0; j < 11; j++) line.push({ x: 1 + (i % 9) + (j % 2) * 0.5, y: 1 + (j * 0.5) })
    lines.push(line)
  }
  const r = parseDd2vtt(JSON.stringify(sample({ line_of_sight: lines })))
  assert.ok(r.ok)
  assert.equal(r.map.walls.length, MAX_WALL_PIECES)
  assert.ok(r.map.warnings.some((w) => /more walls than players/.test(w) && /5000 wall pieces/.test(w)), r.map.warnings.join('|'))
})

// T-281: a multi-level file keeps its first level at the top and the others under `Levels`.
function levelFile(names = ['Basement', 'Ground', '2nd Floor'], over = {}) {
  const lvl = (name, walls) => {
    const { format, ...rest } = sample({ line_of_sight: walls, objects_line_of_sight: [], portals: [], lights: [] })
    return { ...rest, ...(name === undefined ? {} : { level_name: name }) }
  }
  const line = (n) => [Array.from({ length: n + 1 }, (_, i) => ({ x: 1 + (i % 2) * 3, y: 1 + i }))]
  return {
    ...sample({ line_of_sight: line(1), level_name: names[0] }),
    Levels: { 2: lvl(names[2], line(3)), 1: lvl(names[1], line(2)), multi_file: false, map_name: 'Tavern', export_timestamp: 123 },
    ...over,
  }
}

test('Levels: every level is read, bottom first, with its own walls', () => {
  const r = parseDd2vtt(JSON.stringify(levelFile()))
  assert.equal(r.ok, true)
  const lv = r.map.levels
  assert.deepEqual(lv.map((m) => m.levelName), ['Basement', 'Ground', '2nd Floor'])
  assert.deepEqual(lv.map((m) => m.walls.length), [1, 2, 3])
  assert.equal(lv[0].levels, undefined)
  assert.equal(r.map.walls.length, 1)
})

test('Levels: numeric keys sort by value, not as text', () => {
  const f = levelFile()
  const mk = (n) => ({ ...f.Levels[1], level_name: n })
  f.Levels = { 10: mk('Ten'), 2: mk('Two'), 1: mk('One'), multi_file: false }
  const r = parseDd2vtt(JSON.stringify(f))
  assert.deepEqual(r.map.levels.map((m) => m.levelName), ['Basement', 'One', 'Two', 'Ten'])
})

test('Levels: a missing or blank level_name falls back to Floor N by position', () => {
  const f = levelFile(['', 'Ground', undefined])
  delete f.Levels[2].level_name
  const r = parseDd2vtt(JSON.stringify(f))
  assert.deepEqual(r.map.levels.map((m) => m.levelName), ['Floor 1', 'Ground', 'Floor 3'])
})

test('Levels: keys that are not levels are ignored', () => {
  const f = levelFile()
  f.Levels.notes = 'hello'
  f.Levels.extra = { something: 1 }
  const r = parseDd2vtt(JSON.stringify(f))
  assert.equal(r.map.levels.length, 3)
})

test('Levels: multi_file true means the levels are in other files, so only the top level imports', () => {
  const f = levelFile()
  f.Levels.multi_file = true
  const r = parseDd2vtt(JSON.stringify(f))
  assert.equal(r.ok, true)
  assert.equal(r.map.levels, undefined)
})

test('Levels: multi_file absent still reads the levels', () => {
  const f = levelFile()
  delete f.Levels.multi_file
  assert.equal(parseDd2vtt(JSON.stringify(f)).map.levels.length, 3)
})

test('Levels: a file without Levels, or with none that are maps, is a single map as before', () => {
  assert.equal(parseDd2vtt(JSON.stringify(sample())).map.levels, undefined)
  assert.equal(parseDd2vtt(JSON.stringify(sample({ Levels: { multi_file: false } }))).map.levels, undefined)
})

test('Levels: a level that cannot be read is skipped and said so; the rest import', () => {
  const f = levelFile()
  f.Levels[1].image = ''
  const r = parseDd2vtt(JSON.stringify(f))
  assert.deepEqual(r.map.levels.map((m) => m.levelName), ['Basement', 'Floor 2'.replace('Floor 2', '2nd Floor')])
  assert.ok(r.map.warnings.some((w) => w.includes('Level "1" was skipped')))
})

test('Levels: the wall cap and warnings apply to each level, and name the level', () => {
  const f = levelFile()
  const big = Array.from({ length: MAX_WALL_PIECES + 5 }, (_, i) => [{ x: 1, y: 1 + (i % 6) * 0.5 }, { x: 2 + (i % 3), y: 1 + (i % 6) * 0.5 + 0.1 }])
  f.Levels[1].line_of_sight = big
  const r = parseDd2vtt(JSON.stringify(f))
  const lv = r.map.levels
  assert.equal(lv[1].walls.length, MAX_WALL_PIECES)
  assert.ok(r.map.warnings.some((w) => w.startsWith('Ground: ') && w.includes('left out')))
  assert.equal(lv[2].walls.length, 3)
})
