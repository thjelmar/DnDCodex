import type { SceneDoorAnim, SceneLightSource, SceneWall, SceneWallDoor } from '../db/types'

// Reads a Dungeondraft "Universal VTT" export (.dd2vtt) for the battle map (T-246).
// Pure code: no browser, no storage. The file is JSON; its picture is base64 text.
// Everything is checked and tolerated: a missing list is an empty list, an unknown key is
// ignored, and bad data gives a plain-words error instead of a crash.

/** Warn above this many bytes before importing. */
export const DD2VTT_WARN_BYTES = 25 * 1024 * 1024
/** Refuse above this many bytes. */
export const DD2VTT_MAX_BYTES = 60 * 1024 * 1024

export const DD2VTT_LARGE_MESSAGE = 'This file is large. It may be slow to import, especially on a phone.'
export const DD2VTT_TOO_BIG_MESSAGE =
  'This file is too big. In Dungeondraft, export at a lower pixels-per-square, then try again.'

export type Dd2vttSize = 'ok' | 'warn' | 'refuse'

/** How to treat a file of this many bytes. */
/** The most wall pieces one map keeps. About 13,000 pieces would not fit in what players receive (400,000 characters). */
export const MAX_WALL_PIECES = 10_000

/** Drops the points that sit on a straight run, so a long wall drawn in many tiny steps is one piece. */
export function straighten(pts: Point[]): Point[] {
  const out: Point[] = []
  for (const p of pts) {
    const a = out[out.length - 2]
    const b = out[out.length - 1]
    if (a && b) {
      const cross = (b.x - a.x) * (p.y - b.y) - (b.y - a.y) * (p.x - b.x)
      const dot = (b.x - a.x) * (p.x - b.x) + (b.y - a.y) * (p.y - b.y)
      if (Math.abs(cross) < 1e-6 && dot > 0) out.pop()
    }
    out.push(p)
  }
  return out
}

export function dd2vttSizeCheck(bytes: number): Dd2vttSize {
  if (bytes > DD2VTT_MAX_BYTES) return 'refuse'
  if (bytes > DD2VTT_WARN_BYTES) return 'warn'
  return 'ok'
}

export interface Dd2vttMap {
  /** Map size in grid cells. */
  cols: number
  rows: number
  /** Picture pixels in one grid cell, before any downscale. */
  pixelsPerGrid: number
  /** The picture as base64 text (no `data:` prefix) and its type. */
  imageBase64: string
  imageMime: string
  /** Wall pieces, two points each, in cells from the picture's top-left corner. */
  walls: SceneWall[]
  wallDoors: SceneWallDoor[]
  /** Imported lights are always off: Dungeondraft paints its light into the picture. */
  lights: SceneLightSource[]
  /** How many doors kept an animated picture (T-251). */
  animatedDoors: number
  /** How many wall lines the file had that still reach the map (a line is many pieces). */
  wallLines: number
  bakedLighting: boolean
  /** Things that were skipped, in plain words. */
  warnings: string[]
  /** Name from the file's `level_name` (multi-level files only). */
  levelName?: string
  /** Every level of a multi-level file, bottom first, including this one. Absent for a single map. */
  levels?: Dd2vttMap[]
}

export type Dd2vttResult = { ok: true; map: Dd2vttMap } | { ok: false; error: string }

type Point = { x: number; y: number }

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)
const toPoint = (v: unknown): Point | null => (isObj(v) && isNum(v.x) && isNum(v.y) ? { x: v.x, y: v.y } : null)
/** One door picture may be this long as base64 text (about 110 KB of PNG). The sample's are about 10 KB. */
export const DOOR_IMG_MAX_B64 = 150_000
/** All the door pictures on one map, counting a picture once for every door that uses it. */
export const DOOR_IMG_TOTAL_B64 = 600_000
const DEFAULT_SWING_MS = 750
const round5 = (n: number) => Math.round(n * 100000) / 100000
const round3 = (n: number) => Math.round(n * 1000) / 1000

/** True when the segment touches the rectangle 0..cols by 0..rows (Liang-Barsky). */
export function segmentTouchesMap(a: Point, b: Point, cols: number, rows: number): boolean {
  let t0 = 0
  let t1 = 1
  const dx = b.x - a.x
  const dy = b.y - a.y
  const edges: [number, number][] = [
    [-dx, a.x],
    [dx, cols - a.x],
    [-dy, a.y],
    [dy, rows - a.y],
  ]
  for (const [p, q] of edges) {
    if (p === 0) {
      if (q < 0) return false
    } else {
      const r = q / p
      if (p < 0) {
        if (r > t1) return false
        if (r > t0) t0 = r
      } else {
        if (r < t0) return false
        if (r < t1) t1 = r
      }
    }
  }
  return true
}

/** "ffeccd8b" (alpha first) or "eccd8b" becomes "#eccd8b". Anything else is null. */
export function lightColor(hex: unknown): string | null {
  if (typeof hex !== 'string') return null
  const h = hex.trim().replace(/^#/, '')
  if (/^[0-9a-fA-F]{8}$/.test(h)) return `#${h.slice(2).toLowerCase()}`
  if (/^[0-9a-fA-F]{6}$/.test(h)) return `#${h.toLowerCase()}`
  return null
}

/** Guess the picture type from the first bytes of its base64 text. */
function imageMimeOf(b64: string): string | null {
  if (b64.startsWith('iVBORw0KGgo')) return 'image/png'
  if (b64.startsWith('/9j/')) return 'image/jpeg'
  if (b64.startsWith('UklGR')) return 'image/webp'
  return null
}

type Xform = { origin: Point; axisX: Point; axisY: Point }

/** The picture placement from an `animated_doors` instance, or null when it can't be read. */
function readTransform(v: unknown): Xform | null {
  if (!isObj(v)) return null
  const origin = toPoint(v.origin)
  const axisX = toPoint(v.axis_x)
  const axisY = toPoint(v.axis_y)
  if (!origin || !axisX || !axisY) return null
  if (Math.hypot(axisX.x, axisX.y) < 0.01 || Math.hypot(axisY.x, axisY.y) < 0.001) return null
  return { origin, axisX, axisY }
}

/** A door picture as a `data:` URL, or null when it is missing or the wrong kind; 'big' when too large. */
function readDoorImage(asset: unknown): { url: string; len: number } | 'big' | null {
  if (!isObj(asset) || typeof asset.image !== 'string') return null
  let b64 = asset.image.trim()
  const comma = b64.indexOf(',')
  if (b64.startsWith('data:') && comma > 0) b64 = b64.slice(comma + 1)
  const mime = imageMimeOf(b64)
  if (!mime) return null
  if (b64.length > DOOR_IMG_MAX_B64) return 'big'
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(b64)) return null
  return { url: `data:${mime};base64,${b64}`, len: b64.length }
}

/**
 * Builds a door's animation from the portal's `animated_door_id` and the file's `animated_doors`
 * block (AnimatedDoors mod). Returns null when the door can't keep its animation; `why` collects the causes.
 */
function readDoorAnim(
  block: Record<string, unknown> | null,
  id: unknown,
  a: Point,
  b: Point,
  origin: Point,
  budget: { used: number },
  why: Set<string>,
): SceneDoorAnim | null {
  if (!block || (typeof id !== 'string' && typeof id !== 'number')) return null
  const instances = isObj(block.instances) ? block.instances : null
  const inst = instances ? instances[String(id)] : undefined
  if (!isObj(inst)) { why.add('its settings are missing'); return null }
  const assets = isObj(block.assets) ? block.assets : null
  const asset = assets && typeof inst.asset === 'string' ? assets[inst.asset] : undefined
  const img = readDoorImage(asset)
  if (img === 'big') { why.add('its picture is too large'); return null }
  if (!img) { why.add('its picture is missing or not a PNG, JPEG or WebP image'); return null }
  const tf = readTransform(inst.transform)
  if (!tf) { why.add('its position is missing'); return null }
  if (budget.used + img.len > DOOR_IMG_TOTAL_B64) { why.add('the pictures on this map are too large together'); return null }
  budget.used += img.len

  const idx = inst.hinge_bound_index
  let hinge: 'a' | 'b' = idx === 1 ? 'b' : 'a'
  const hp = Array.isArray(inst.bounds) && (idx === 0 || idx === 1) ? toPoint(inst.bounds[idx]) : null
  if (hp) hinge = Math.hypot(hp.x - a.x, hp.y - a.y) <= Math.hypot(hp.x - b.x, hp.y - b.y) ? 'a' : 'b'

  const anim = isObj(inst.animation) ? inst.animation : {}
  const dir: 1 | -1 = anim.direction === -1 ? -1 : 1
  const swing = Math.min(180, Math.max(0, isNum(inst.swing_degrees) ? inst.swing_degrees : 90))
  const foundry = isObj(inst.targets) && isObj(inst.targets.foundry) ? inst.targets.foundry : null
  const fa = foundry && isObj(foundry.animation) ? foundry.animation : null
  const ms = fa && isNum(fa.duration) && fa.duration >= 50 && fa.duration <= 10000 ? Math.round(fa.duration) : DEFAULT_SWING_MS
  return {
    img: img.url,
    // Only the origin is a point on the map. The axes are lengths, so they don't move with the origin.
    origin: [round5(tf.origin.x - origin.x), round5(tf.origin.y - origin.y)],
    axisX: [round5(tf.axisX.x), round5(tf.axisX.y)],
    axisY: [round5(tf.axisY.x), round5(tf.axisY.y)],
    hinge,
    swing,
    dir,
    ...(anim.double === true ? { double: true as const } : {}),
    ms,
  }
}

/** Level keys in file order: numbers first by value (bottom floor first), then any other key by name. */
function levelKeys(levels: Record<string, unknown>): string[] {
  return Object.keys(levels)
    .filter((k) => isObj(levels[k]) && isObj((levels[k] as Record<string, unknown>).resolution))
    .sort((x, y) => {
      const nx = /^-?\d+$/.test(x) ? Number(x) : NaN
      const ny = /^-?\d+$/.test(y) ? Number(y) : NaN
      if (!Number.isNaN(nx) && !Number.isNaN(ny)) return nx - ny
      if (!Number.isNaN(nx)) return -1
      if (!Number.isNaN(ny)) return 1
      return x < y ? -1 : x > y ? 1 : 0
    })
}

/**
 * Parses the text of a `.dd2vtt` file. Never throws: bad data comes back as
 * `{ ok: false, error }` in plain words.
 *
 * A multi-level export (T-281) keeps the first level at the top and the others in a `Levels`
 * object. `multi_file: true` would mean the other levels live in separate files, so only
 * `false` or a missing flag reads `Levels` from this file. When it has levels, `map.levels`
 * lists every level, bottom first, each with its own picture, walls, doors and lights.
 */
export function parseDd2vtt(text: string): Dd2vttResult {
  let raw: unknown
  try {
    raw = JSON.parse(text)
  } catch {
    return { ok: false, error: 'That file is not a Dungeondraft map. In Dungeondraft, use File, Export, Universal VTT, and pick the .dd2vtt file.' }
  }
  if (!isObj(raw)) return { ok: false, error: 'That file is not a Dungeondraft map.' }
  const first = parseLevel(raw)
  if (!first.ok) return first
  // The flag sits inside `Levels`; a top-level copy counts too.
  const levels = isObj(raw.Levels) && raw.Levels.multi_file !== true && raw.multi_file !== true ? raw.Levels : null
  const keys = levels ? levelKeys(levels) : []
  if (!levels || keys.length === 0) return first

  const all: Dd2vttMap[] = [first.map]
  const skipped: string[] = []
  const nameOf = (m: Dd2vttMap, i: number, v: Record<string, unknown>) => {
    const n = typeof v.level_name === 'string' ? v.level_name.trim().slice(0, 40) : ''
    m.levelName = n || `Floor ${i + 1}`
  }
  nameOf(first.map, 0, raw)
  for (const k of keys) {
    const v = levels[k] as Record<string, unknown>
    const r = parseLevel(v)
    if (!r.ok) {
      skipped.push(`Level "${k}" was skipped: ${r.error}`)
      continue
    }
    nameOf(r.map, all.length, v)
    all.push(r.map)
  }
  if (all.length > 1) {
    // Each level's notes say which level they belong to; the first map carries them all.
    const warnings = [...all.flatMap((m) => m.warnings.map((w) => `${m.levelName}: ${w}`)), ...skipped]
    // The list holds a copy of the first level, so the first map doesn't contain itself.
    first.map.levels = all.map((m) => (m === first.map ? { ...m } : m))
    first.map.warnings = warnings
  } else {
    first.map.warnings = [...first.map.warnings, ...skipped]
  }
  return first
}

function parseLevel(raw: Record<string, unknown>): Dd2vttResult {
  const warnings: string[] = []

  if (raw.format !== undefined && !isNum(raw.format)) {
    return { ok: false, error: 'That file has no readable version number, so it may not be a Dungeondraft map.' }
  }

  const res = raw.resolution
  const size = isObj(res) ? toPoint(res.map_size) : null
  const ppg = isObj(res) ? res.pixels_per_grid : undefined
  if (!isObj(res) || !size || !isNum(ppg)) {
    return { ok: false, error: 'This file does not say how big the map is, so it can\'t be imported.' }
  }
  if (size.x < 1 || size.y < 1 || size.x > 1000 || size.y > 1000 || ppg < 1 || ppg > 4000) {
    return { ok: false, error: 'This file\'s map size is out of range, so it can\'t be imported.' }
  }
  const origin = toPoint(res.map_origin) ?? { x: 0, y: 0 }
  const cols = size.x
  const rows = size.y

  let imageBase64 = typeof raw.image === 'string' ? raw.image.trim() : ''
  const comma = imageBase64.indexOf(',')
  if (imageBase64.startsWith('data:') && comma > 0) imageBase64 = imageBase64.slice(comma + 1)
  if (!imageBase64) return { ok: false, error: 'This file has no map picture in it.' }
  const imageMime = imageMimeOf(imageBase64)
  if (!imageMime) return { ok: false, error: 'The picture in this file is not a PNG, JPEG or WebP image, so it can\'t be imported.' }

  let n = 0
  const walls: SceneWall[] = []
  let wallLines = 0
  let dropped = 0
  const lineSets = [raw.line_of_sight, raw.objects_line_of_sight]
  for (const set of lineSets) {
    if (!Array.isArray(set)) continue
    for (const line of set) {
      if (!Array.isArray(line)) continue
      const pts = straighten(line.map(toPoint).filter((p): p is Point => p !== null).map((p) => ({ x: p.x - origin.x, y: p.y - origin.y })))
      let kept = 0
      for (let i = 0; i + 1 < pts.length; i++) {
        const a = pts[i]
        const b = pts[i + 1]
        if (a.x === b.x && a.y === b.y) continue
        if (!segmentTouchesMap(a, b, cols, rows)) { dropped++; continue }
        walls.push({ id: `w${++n}`, a: [round3(a.x), round3(a.y)], b: [round3(b.x), round3(b.y)] })
        kept++
      }
      if (kept > 0) wallLines++
    }
  }
  if (walls.length > MAX_WALL_PIECES) {
    const lost = walls.length - MAX_WALL_PIECES
    walls.length = MAX_WALL_PIECES
    warnings.push(`This map has more walls than players' devices can take, so ${lost} wall piece${lost === 1 ? '' : 's'} at the end of the file ${lost === 1 ? 'was' : 'were'} left out. Check the walls in the editor and add any that are missing.`)
  }
  if (dropped > 0) warnings.push(`${dropped} wall piece${dropped === 1 ? '' : 's'} outside the map ${dropped === 1 ? 'was' : 'were'} skipped.`)

  const wallDoors: SceneWallDoor[] = []
  const doorBlock = isObj(raw.animated_doors) ? raw.animated_doors : null
  const doorBudget = { used: 0 }
  const doorWhy = new Set<string>()
  let animatedLost = 0
  if (Array.isArray(raw.portals)) {
    let skipped = 0
    for (const p of raw.portals) {
      if (!isObj(p)) { skipped++; continue }
      let a: Point | null = null
      let b: Point | null = null
      if (Array.isArray(p.bounds) && p.bounds.length >= 2) {
        a = toPoint(p.bounds[0])
        b = toPoint(p.bounds[1])
      }
      if (!a || !b) {
        // No end points: build a one-square door through `position`, along `rotation`.
        const pos = toPoint(p.position)
        if (!pos) { skipped++; continue }
        const rot = isNum(p.rotation) ? p.rotation : 0
        const dx = Math.cos(rot) / 2
        const dy = Math.sin(rot) / 2
        a = { x: pos.x - dx, y: pos.y - dy }
        b = { x: pos.x + dx, y: pos.y + dy }
      }
      a = { x: a.x - origin.x, y: a.y - origin.y }
      b = { x: b.x - origin.x, y: b.y - origin.y }
      if (!segmentTouchesMap(a, b, cols, rows)) { skipped++; continue }
      const wantsAnim = p.animated !== false && p.animated_door_id !== undefined && p.animated_door_id !== ''
      const anim = wantsAnim ? readDoorAnim(doorBlock, p.animated_door_id, a, b, origin, doorBudget, doorWhy) : null
      if (wantsAnim && doorBlock && !anim) animatedLost++
      wallDoors.push({ id: `d${wallDoors.length + 1}`, a: [round3(a.x), round3(a.y)], b: [round3(b.x), round3(b.y)], open: p.closed === false, ...(anim ? { anim } : {}) })
    }
    if (skipped > 0) warnings.push(`${skipped} door${skipped === 1 ? '' : 's'} could not be read and ${skipped === 1 ? 'was' : 'were'} skipped.`)
  }
  if (animatedLost > 0) {
    warnings.push(`The picture of ${animatedLost} animated door${animatedLost === 1 ? '' : 's'} was skipped (${[...doorWhy].join('; ')}). ${animatedLost === 1 ? 'It imports' : 'They import'} as a plain door.`)
  }

  const lights: SceneLightSource[] = []
  if (Array.isArray(raw.lights)) {
    let skipped = 0
    for (const l of raw.lights) {
      const pos = isObj(l) ? toPoint(l.position) : null
      if (!isObj(l) || !pos || !isNum(l.range) || l.range <= 0) { skipped++; continue }
      const dimFt = Math.round(l.range * 5 * 10) / 10
      const color = lightColor(l.color)
      lights.push({
        id: `l${lights.length + 1}`,
        col: round3(pos.x - origin.x),
        row: round3(pos.y - origin.y),
        brightFt: Math.round((dimFt / 2) * 10) / 10,
        dimFt,
        ...(color ? { color } : {}),
        on: false,
      })
    }
    if (skipped > 0) warnings.push(`${skipped} light${skipped === 1 ? '' : 's'} could not be read and ${skipped === 1 ? 'was' : 'were'} skipped.`)
  }

  const env = isObj(raw.environment) ? raw.environment : {}
  return {
    ok: true,
    map: {
      cols, rows, pixelsPerGrid: ppg, imageBase64, imageMime,
      walls, wallDoors, lights, wallLines,
      animatedDoors: wallDoors.filter((d) => d.anim).length,
      bakedLighting: env.baked_lighting === true,
      warnings,
    },
  }
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`

/** The line the import screen shows: what was found in the file. */
export function describeDd2vtt(m: Dd2vttMap): string {
  const size = `Map ${m.cols} × ${m.rows} squares.`
  if (m.walls.length === 0 && m.wallDoors.length === 0 && m.lights.length === 0) {
    return `${size} Image only: no walls, doors or lights.`
  }
  return `${size} ${plural(m.wallLines, 'wall line')}, ${plural(m.wallDoors.length, 'door')}${m.animatedDoors > 0 ? ` (${m.animatedDoors} animated)` : ''}, ${plural(m.lights.length, 'light')}.`
}

/** Turns base64 text into a Blob a slice at a time, so a big picture is never held twice at full size. */
export function base64ToBlob(b64: string, mime: string): Blob {
  const SLICE = 1024 * 1024 // base64 characters per slice; a multiple of 4
  const parts: Uint8Array<ArrayBuffer>[] = []
  for (let i = 0; i < b64.length; i += SLICE) {
    const bin = atob(b64.slice(i, i + SLICE))
    const bytes = new Uint8Array(bin.length)
    for (let j = 0; j < bin.length; j++) bytes[j] = bin.charCodeAt(j)
    parts.push(bytes)
  }
  return new Blob(parts, { type: mime })
}
