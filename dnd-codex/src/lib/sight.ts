import type { SceneFog, SceneGrid, SceneLightSource, SceneToken, SceneWall, SceneWallDoor } from '../db/types'
import { darknessOf, glowCells, glowsOf, litCells, senses, type Lit } from './light.ts'

// Automatic fog (T-248): what the party's tokens can see, worked out from walls and doors.
// Pure, and in grid cells throughout. Only the DM's device runs this (and the demo's fake DM):
// players receive the resulting cells and tokens, never the walls.

export type Pt = [number, number]
export type Seg = [number, number, number, number]
export interface Bounds { minX: number; minY: number; maxX: number; maxY: number }
export interface Polygon { origin: Pt; angles: number[]; points: Pt[] }

/** How far (in cells) a door or window may sit off a wall and still cut through it. */
const ON_WALL = 0.2
/** Angle either side of a corner that a ray is also cast at, to see past it. */
const PAST = 1e-6

// ── What blocks sight ──────────────────────────────────────────────────────

/** `wall` with the stretch that `gap` lies along removed. Unchanged if `gap` isn't on it. */
function cut(wall: Seg, gap: Seg): Seg[] {
  const [ax, ay, bx, by] = wall
  const dx = bx - ax
  const dy = by - ay
  const len = Math.hypot(dx, dy)
  if (len < 1e-9) return [wall]
  const off = (x: number, y: number) => Math.abs((x - ax) * dy - (y - ay) * dx) / len
  if (off(gap[0], gap[1]) > ON_WALL || off(gap[2], gap[3]) > ON_WALL) return [wall]
  const along = (x: number, y: number) => ((x - ax) * dx + (y - ay) * dy) / (len * len)
  const t0 = along(gap[0], gap[1])
  const t1 = along(gap[2], gap[3])
  const from = Math.max(0, Math.min(t0, t1))
  const to = Math.min(1, Math.max(t0, t1))
  if (to - from <= 1e-9) return [wall]
  const at = (t: number): Pt => [ax + dx * t, ay + dy * t]
  const out: Seg[] = []
  if (from > 1e-6) out.push([ax, ay, ...at(from)])
  if (to < 1 - 1e-6) out.push([...at(to), bx, by])
  return out
}

/**
 * The line pieces that stop sight. A window, and a door that stands open, cut their opening
 * out of any wall they sit on (an imported wall often runs underneath). A closed, locked or
 * secret door blocks.
 */
export function sightBlockers(walls: SceneWall[], doors: SceneWallDoor[]): Seg[] {
  const seg = (p: { a: Pt; b: Pt }): Seg => [p.a[0], p.a[1], p.b[0], p.b[1]]
  const blocks = (d: SceneWallDoor) => !d.open || !!d.locked || !!d.secret
  const openings = [...walls.filter((w) => w.kind === 'window'), ...doors.filter((d) => !blocks(d))].map(seg)
  let solid = walls.filter((w) => w.kind !== 'window').map(seg)
  for (const gap of openings) solid = solid.flatMap((w) => cut(w, gap))
  return [...solid, ...doors.filter(blocks).map(seg)]
}

// ── Visibility polygon ─────────────────────────────────────────────────────

/** The part of a segment inside the bounds, or null. */
function clip([ax, ay, bx, by]: Seg, b: Bounds): Seg | null {
  const dx = bx - ax
  const dy = by - ay
  let lo = 0
  let hi = 1
  const edges: [number, number][] = [[-dx, ax - b.minX], [dx, b.maxX - ax], [-dy, ay - b.minY], [dy, b.maxY - ay]]
  for (const [p, q] of edges) {
    if (p === 0) {
      if (q < 0) return null
      continue
    }
    const t = q / p
    if (p < 0) lo = Math.max(lo, t)
    else hi = Math.min(hi, t)
    if (lo > hi) return null
  }
  return [ax + dx * lo, ay + dy * lo, ax + dx * hi, ay + dy * hi]
}

/** Where two segments cross in their middles (walls drawn over each other), or null. */
function crossing(p: Seg, q: Seg): Pt | null {
  const rx = p[2] - p[0]
  const ry = p[3] - p[1]
  const sx = q[2] - q[0]
  const sy = q[3] - q[1]
  const den = rx * sy - ry * sx
  if (Math.abs(den) < 1e-12) return null
  const t = ((q[0] - p[0]) * sy - (q[1] - p[1]) * sx) / den
  const u = ((q[0] - p[0]) * ry - (q[1] - p[1]) * rx) / den
  if (t <= 1e-9 || t >= 1 - 1e-9 || u <= 1e-9 || u >= 1 - 1e-9) return null
  return [p[0] + rx * t, p[1] + ry * t]
}

function distanceTo([ax, ay, bx, by]: Seg, x: number, y: number): number {
  const dx = bx - ax
  const dy = by - ay
  const len2 = dx * dx + dy * dy
  const t = len2 ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / len2)) : 0
  return Math.hypot(x - ax - dx * t, y - ay - dy * t)
}

/**
 * The area seen from `from`: a ray to every wall end (and just past it), keeping the nearest
 * hit. The bounds (the map's edge) close the shape. Sight has no range limit.
 */
export function visibilityPolygon(from: Pt, segments: Seg[], bounds: Bounds): Polygon {
  const { minX, minY, maxX, maxY } = bounds
  const segs: Seg[] = [[minX, minY, maxX, minY], [maxX, minY, maxX, maxY], [maxX, maxY, minX, maxY], [minX, maxY, minX, minY]]
  for (const s of segments) {
    const c = clip(s, bounds)
    if (c) segs.push(c)
  }
  let [ox, oy] = from
  // Standing exactly on a wall: step a hair to one side, or nothing (or everything) shows.
  if (segs.some((s) => distanceTo(s, ox, oy) < 1e-4)) {
    ox += 0.001
    oy += 0.0013
  }

  const angles: number[] = []
  const aim = (x: number, y: number) => {
    const a = Math.atan2(y - oy, x - ox)
    angles.push(a - PAST, a, a + PAST)
  }
  for (let i = 0; i < segs.length; i++) {
    const s = segs[i]
    aim(s[0], s[1])
    aim(s[2], s[3])
    for (let j = i + 1; j < segs.length; j++) {
      const hit = crossing(s, segs[j])
      if (hit) aim(hit[0], hit[1])
    }
  }
  angles.sort((a, b) => a - b)
  const n = angles.length

  // Each wall only meets the rays inside the angle it covers, so walk those instead of
  // testing every ray against every wall.
  const cos = new Float64Array(n)
  const sin = new Float64Array(n)
  for (let i = 0; i < n; i++) {
    cos[i] = Math.cos(angles[i])
    sin[i] = Math.sin(angles[i])
  }
  const best = new Float64Array(n).fill(Infinity)
  const firstFrom = (a: number) => {
    let lo = 0
    let hi = n
    while (lo < hi) {
      const mid = (lo + hi) >> 1
      if (angles[mid] < a) lo = mid + 1
      else hi = mid
    }
    return lo
  }
  for (const [ax, ay, bx, by] of segs) {
    const sx = bx - ax
    const sy = by - ay
    let from = Math.atan2(ay - oy, ax - ox)
    let to = Math.atan2(by - oy, bx - ox)
    if (from > to) [from, to] = [to, from]
    // The two ends are less than half a turn apart, unless the wall spans the ±180° seam.
    const spans: [number, number][] = to - from <= Math.PI ? [[from, to]] : [[-Math.PI, from], [to, Math.PI]]
    // A wall ending right on the seam also meets the rays just across it.
    if (from - 2 * PAST < -Math.PI) spans.push([Math.PI - 2 * PAST, Math.PI + 2 * PAST])
    if (to + 2 * PAST > Math.PI) spans.push([-Math.PI - 2 * PAST, -Math.PI + 2 * PAST])
    for (const [lo, hi] of spans) {
      for (let i = firstFrom(lo - 2 * PAST); i < n && angles[i] <= hi + 2 * PAST; i++) {
        const den = cos[i] * sy - sin[i] * sx
        if (den > -1e-12 && den < 1e-12) continue
        const u = ((ax - ox) * sin[i] - (ay - oy) * cos[i]) / den
        if (u < -1e-9 || u > 1 + 1e-9) continue
        const t = ((ax - ox) * sy - (ay - oy) * sx) / den
        if (t > 0 && t < best[i]) best[i] = t
      }
    }
  }

  const seen: number[] = []
  const points: Pt[] = []
  for (let i = 0; i < n; i++) {
    if (best[i] === Infinity || angles[i] === seen[seen.length - 1]) continue
    seen.push(angles[i])
    points.push([ox + cos[i] * best[i], oy + sin[i] * best[i]])
  }
  return { origin: [ox, oy], angles: seen, points }
}

/** True if the point is inside the polygon. The rays are sorted, so this is a binary search. */
export function inPolygon({ origin, angles, points }: Polygon, x: number, y: number): boolean {
  const n = angles.length
  if (n < 3) return false
  const dx = x - origin[0]
  const dy = y - origin[1]
  if (!dx && !dy) return true
  const a = Math.atan2(dy, dx)
  let lo = 0
  let hi = n
  while (lo < hi) {
    const mid = (lo + hi) >> 1
    if (angles[mid] <= a) lo = mid + 1
    else hi = mid
  }
  const p = points[(lo - 1 + n) % n]
  const q = points[lo % n]
  const ex = q[0] - p[0]
  const ey = q[1] - p[1]
  const side = (px: number, py: number) => ex * (py - p[1]) - ey * (px - p[0])
  const o = side(origin[0], origin[1])
  return side(x, y) * Math.sign(o) >= -1e-9
}

// ── Tokens and cells ───────────────────────────────────────────────────────

export interface SightScene {
  tokens: SceneToken[]
  walls?: SceneWall[]
  wallDoors?: SceneWallDoor[]
  /** Only read with dynamic lighting on. */
  lights?: SceneLightSource[]
  grid: SceneGrid
  width: number
  height: number
}

/** A token the party sees through: one a player controls, or marked as a character. */
export function isPartyToken(t: { controlledBy?: string | null; kind?: string; hidden?: boolean }): boolean {
  return !t.hidden && (!!t.controlledBy || t.kind === 'character' || t.kind === 'hero')
}

/** The map's edge in cells, widened to whole cells. */
export function mapBounds(grid: SceneGrid, width: number, height: number): Bounds {
  return {
    minX: Math.floor(-grid.offsetX / grid.cellPx),
    minY: Math.floor(-grid.offsetY / grid.cellPx),
    maxX: Math.ceil((width - grid.offsetX) / grid.cellPx),
    maxY: Math.ceil((height - grid.offsetY) / grid.cellPx),
  }
}

/** The "col,row" cells one token sees: each whose center is in view, and the ones it stands on. */
export function tokenSight(t: { col: number; row: number; size: number }, segments: Seg[], bounds: Bounds): string[] {
  const poly = visibilityPolygon([t.col + t.size / 2, t.row + t.size / 2], segments, bounds)
  const xs = poly.points.map((p) => p[0])
  const ys = poly.points.map((p) => p[1])
  const lowX = Math.floor(xs.reduce((m, v) => Math.min(m, v), Infinity))
  const highX = Math.ceil(xs.reduce((m, v) => Math.max(m, v), -Infinity))
  const lowY = Math.floor(ys.reduce((m, v) => Math.min(m, v), Infinity))
  const highY = Math.ceil(ys.reduce((m, v) => Math.max(m, v), -Infinity))
  const keys = new Set<string>()
  for (let c = lowX; c < highX; c++)
    for (let r = lowY; r < highY; r++) if (inPolygon(poly, c + 0.5, r + 0.5)) keys.add(`${c},${r}`)
  for (let dc = 0; dc < t.size; dc++) for (let dr = 0; dr < t.size; dr++) keys.add(`${t.col + dc},${t.row + dr}`)
  return [...keys]
}

// One map's worth of answers, so a token or light that hasn't moved isn't worked out again.
let cache: { key: string; segments: Seg[]; bounds: Bounds; byToken: Map<string, string[]>; byGlow: Map<string, string[]> } | null = null

/** Every cell the party can see right now. */
export function partySight(scene: SightScene): Set<string> {
  const bounds = mapBounds(scene.grid, scene.width, scene.height)
  const walls = scene.walls ?? []
  const doors = scene.wallDoors ?? []
  const key = JSON.stringify([
    bounds,
    walls.map((w) => [w.a, w.b, w.kind]),
    doors.map((d) => [d.a, d.b, d.open, d.locked, d.secret]),
  ])
  if (cache?.key !== key) cache = { key, segments: sightBlockers(walls, doors), bounds, byToken: new Map(), byGlow: new Map() }
  let light: Lit | null = null
  if (scene.grid.lighting) {
    const { segments, byGlow } = cache
    light = litCells(darknessOf(scene.grid), glowsOf(scene.lights, scene.tokens), (g) => {
      const at = `${g.col},${g.row},${g.dimFt},${g.brightFt}`
      let cells = byGlow.get(at)
      if (!cells) {
        if (byGlow.size > 500) byGlow.clear()
        byGlow.set(at, (cells = glowCells(g, segments, bounds)))
      }
      return cells
    })
  }
  const out = new Set<string>()
  for (const t of scene.tokens) {
    if (!isPartyToken(t) || t.vision?.sees === false) continue
    const at = `${t.col},${t.row},${t.size}`
    let cells = cache.byToken.get(at)
    if (!cells) {
      if (cache.byToken.size > 200) cache.byToken.clear()
      cells = tokenSight(t, cache.segments, cache.bounds)
      cache.byToken.set(at, cells)
    }
    if (!light) {
      for (const k of cells) out.add(k)
      continue
    }
    const center: Pt = [t.col + t.size / 2, t.row + t.size / 2]
    for (const k of cells) if (!out.has(k) && senses(t.vision, k, center, t.size / 2 - 0.5, light)) out.add(k)
    for (let dc = 0; dc < t.size; dc++) for (let dr = 0; dr < t.size; dr++) out.add(`${t.col + dc},${t.row + dr}`)
  }
  return out
}

// ── Fog ────────────────────────────────────────────────────────────────────

export function autoFogOn(fog: { enabled: boolean; auto?: boolean } | null | undefined): boolean {
  return !!(fog?.enabled && fog.auto)
}

/** The party's sight when automatic fog or dynamic lighting is on, else null (no sight rules apply). */
export function sightFor(scene: SightScene, fog: SceneFog | null | undefined): Set<string> | null {
  return autoFogOn(fog) || scene.grid.lighting ? partySight(scene) : null
}

/** The fog with the seen cells added. The same object when there is nothing new, or when
 *  automatic fog is off or paused. Cells are never taken away. */
export function addSeen(fog: SceneFog, seen: Set<string> | null): SceneFog {
  if (!seen || !autoFogOn(fog) || fog.paused) return fog
  const have = new Set(fog.revealed)
  const fresh = [...seen].filter((k) => !have.has(k))
  return fresh.length ? { ...fog, revealed: [...fog.revealed, ...fresh] } : fog
}

/** Where the given tokens look from, for the lighting picture. */
export function viewersOf(tokens: SceneToken[]): { center: Pt; reach: number; vision: SceneToken['vision'] }[] {
  return tokens.map((t) => ({ center: [t.col + t.size / 2, t.row + t.size / 2], reach: t.size / 2 - 0.5, vision: t.vision }))
}
