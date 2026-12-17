import type { SceneLightSource, SceneWall, SceneWallDoor } from '../db/types'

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
  /** How many wall lines the file had that still reach the map (a line is many pieces). */
  wallLines: number
  bakedLighting: boolean
  /** Things that were skipped, in plain words. */
  warnings: string[]
}

export type Dd2vttResult = { ok: true; map: Dd2vttMap } | { ok: false; error: string }

type Point = { x: number; y: number }

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)
const toPoint = (v: unknown): Point | null => (isObj(v) && isNum(v.x) && isNum(v.y) ? { x: v.x, y: v.y } : null)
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

/**
 * Parses the text of a `.dd2vtt` file. Never throws: bad data comes back as
 * `{ ok: false, error }` in plain words.
 */
export function parseDd2vtt(text: string): Dd2vttResult {
  let raw: unknown
  try {
    raw = JSON.parse(text)
  } catch {
    return { ok: false, error: 'That file is not a Dungeondraft map. In Dungeondraft, use File, Export, Universal VTT, and pick the .dd2vtt file.' }
  }
  if (!isObj(raw)) return { ok: false, error: 'That file is not a Dungeondraft map.' }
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
      const pts = line.map(toPoint).filter((p): p is Point => p !== null).map((p) => ({ x: p.x - origin.x, y: p.y - origin.y }))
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
  if (dropped > 0) warnings.push(`${dropped} wall piece${dropped === 1 ? '' : 's'} outside the map ${dropped === 1 ? 'was' : 'were'} skipped.`)

  const wallDoors: SceneWallDoor[] = []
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
      wallDoors.push({ id: `d${wallDoors.length + 1}`, a: [round3(a.x), round3(a.y)], b: [round3(b.x), round3(b.y)], open: p.closed === false })
    }
    if (skipped > 0) warnings.push(`${skipped} door${skipped === 1 ? '' : 's'} could not be read and ${skipped === 1 ? 'was' : 'were'} skipped.`)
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
  return `${size} ${plural(m.wallLines, 'wall line')}, ${plural(m.wallDoors.length, 'door')}, ${plural(m.lights.length, 'light')}.`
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
