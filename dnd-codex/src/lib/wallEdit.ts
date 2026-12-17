import type { SceneLightSource, SceneWall, SceneWallDoor } from '../db/types'

// Editing walls and doors by hand (T-247). Pure functions: every one takes the lists and
// returns new lists, so the board code only has to call them and keep undo steps.
// All points are fractional grid cells, the same units the scene stores.

export type Pt = [number, number]

/** Everything the editor changes at once, so one undo step covers it. */
export interface WallData {
  walls: SceneWall[]
  wallDoors: SceneWallDoor[]
  lights: SceneLightSource[]
}

/** What the DM sees in the type panel. */
export type PieceType = 'wall' | 'window' | 'door' | 'secret'

type Seg = { id: string; a: Pt; b: Pt }
type IdGen = (prefix: 'w' | 'd') => string

/** Two points closer than this count as the same point. */
const SAME = 0.001
/** A split closer than this to an end does nothing. */
const END_MARGIN = 0.05
/** How near an existing wall end a click snaps to it, in cells. */
export const END_SNAP = 0.3
/** Ends this close but not joined are a gap that could leak sight, in cells. */
export const GAP_TOLERANCE = 0.25

const r3 = (n: number) => Math.round(n * 1000) / 1000
const pt = (p: Pt): Pt => [r3(p[0]), r3(p[1])]
const dist = (p: Pt, q: Pt) => Math.hypot(p[0] - q[0], p[1] - q[1])
const same = (p: Pt, q: Pt) => dist(p, q) < SAME

export const defaultId: IdGen = (prefix) => `${prefix}${Math.random().toString(36).slice(2, 8)}${Date.now().toString(36).slice(-3)}`

// ── Walls ───────────────────────────────────────────────────────────────────

/** Adds one piece. A piece with no length is ignored. */
export function addWall(walls: SceneWall[], a: Pt, b: Pt, gen: IdGen = defaultId): SceneWall[] {
  if (dist(a, b) < END_MARGIN) return walls
  return [...walls, { id: gen('w'), a: pt(a), b: pt(b) }]
}

/** A run of clicked points becomes one piece between each pair. */
export function addRun(walls: SceneWall[], points: Pt[], gen: IdGen = defaultId): SceneWall[] {
  let out = walls
  for (let i = 1; i < points.length; i++) out = addWall(out, points[i - 1], points[i], gen)
  return out
}

/**
 * A door picture from a Dungeondraft file is placed for the door's original end points (T-251).
 * Moving an end drops the picture and its swing; the door stays as a plain door. Simpler and safer
 * than stretching a picture to fit, which would distort it.
 */
function dropPictureIfMoved<T extends Seg>(before: T, after: T): T {
  if (!('anim' in after) || (same(before.a, after.a) && same(before.b, after.b))) return after
  const { anim: _anim, ...rest } = after as T & { anim?: unknown }
  return rest as unknown as T
}

/** Moves every piece end that sits on `from` to `to`. A piece that shrinks to nothing goes away. */
export function moveEndpoint<T extends Seg>(items: T[], from: Pt, to: Pt): T[] {
  const dest = pt(to)
  return items
    .map((w) =>
      dropPictureIfMoved(w, {
        ...w,
        a: same(w.a, from) ? dest : w.a,
        b: same(w.b, from) ? dest : w.b,
      }),
    )
    .filter((w) => dist(w.a, w.b) >= SAME)
}

/** Drags one end of one piece. With `withJoined`, pieces that share that end follow it. */
export function movePieceEnd<T extends Seg>(items: T[], id: string, end: 'a' | 'b', to: Pt, withJoined: boolean): T[] {
  const piece = items.find((w) => w.id === id)
  if (!piece) return items
  if (withJoined) return moveEndpoint(items, piece[end], to)
  const dest = pt(to)
  return items.map((w) => (w.id === id ? dropPictureIfMoved(w, { ...w, [end]: dest }) : w)).filter((w) => dist(w.a, w.b) >= SAME)
}

/** The closest point to `p` on the segment `a`-`b`, and how far along (0 to 1). */
export function projectOnSegment(p: Pt, a: Pt, b: Pt): { point: Pt; t: number; dist: number } {
  const dx = b[0] - a[0]
  const dy = b[1] - a[1]
  const len2 = dx * dx + dy * dy
  const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / len2))
  const point: Pt = [a[0] + dx * t, a[1] + dy * t]
  return { point, t, dist: dist(p, point) }
}

/** Cuts one piece in two at the spot on it nearest `p`. Near an end it does nothing. */
export function splitWall(walls: SceneWall[], id: string, p: Pt, gen: IdGen = defaultId): SceneWall[] {
  const i = walls.findIndex((w) => w.id === id)
  if (i < 0) return walls
  const w = walls[i]
  const proj = projectOnSegment(p, w.a, w.b)
  if (dist(proj.point, w.a) < END_MARGIN || dist(proj.point, w.b) < END_MARGIN) return walls
  const at = pt(proj.point)
  const first: SceneWall = { ...w, b: at }
  const second: SceneWall = { ...w, id: gen('w'), a: at }
  return [...walls.slice(0, i), first, second, ...walls.slice(i + 1)]
}

export function deleteWall(walls: SceneWall[], id: string): SceneWall[] {
  return walls.filter((w) => w.id !== id)
}

// ── Gaps ────────────────────────────────────────────────────────────────────

export interface WallGap {
  /** The two nearly touching ends. */
  points: [Pt, Pt]
  /** Halfway between them: where the gap marker sits and where a join meets. */
  at: Pt
}

/** Ends of different pieces that almost touch but are not the same point. */
export function findGaps(walls: SceneWall[], tolerance = GAP_TOLERANCE): WallGap[] {
  const spots = new Map<string, { p: Pt; ids: Set<string> }>()
  for (const w of walls) {
    for (const p of [w.a, w.b]) {
      const key = `${r3(p[0])},${r3(p[1])}`
      const s = spots.get(key) ?? { p: [r3(p[0]), r3(p[1])] as Pt, ids: new Set<string>() }
      s.ids.add(w.id)
      spots.set(key, s)
    }
  }
  const list = [...spots.values()]
  const gaps: WallGap[] = []
  for (let i = 0; i < list.length; i++) {
    for (let j = i + 1; j < list.length; j++) {
      const d = dist(list[i].p, list[j].p)
      if (d < SAME || d > tolerance) continue
      const ids = new Set([...list[i].ids, ...list[j].ids])
      if (ids.size < 2) continue // the two ends of one short piece
      gaps.push({ points: [list[i].p, list[j].p], at: pt([(list[i].p[0] + list[j].p[0]) / 2, (list[i].p[1] + list[j].p[1]) / 2]) })
    }
  }
  return gaps
}

/** Moves both ends of a gap to the middle, so they meet. */
export function joinGap(walls: SceneWall[], gap: WallGap): SceneWall[] {
  return moveEndpoint(moveEndpoint(walls, gap.points[0], gap.at), gap.points[1], gap.at)
}

/** Closes every gap. Returns the new walls and how many gaps it closed. */
export function joinNearby(walls: SceneWall[], tolerance = GAP_TOLERANCE): { walls: SceneWall[]; count: number } {
  let out = walls
  let count = 0
  for (let guard = 0; guard < 500; guard++) {
    const [g] = findGaps(out, tolerance)
    if (!g) break
    out = joinGap(out, g)
    count++
  }
  return { walls: out, count }
}

// ── Snapping ────────────────────────────────────────────────────────────────

/**
 * Snaps a clicked point to what the DM most likely meant: an existing wall end close by,
 * else a grid corner or the middle of a grid edge. `free` keeps the point where it is.
 */
export function snapPoint(p: Pt, walls: Array<{ a: Pt; b: Pt }>, opts: { free?: boolean } = {}): Pt {
  if (opts.free) return pt(p)
  let best: Pt | null = null
  let bestD = END_SNAP
  for (const w of walls) {
    for (const e of [w.a, w.b]) {
      const d = dist(p, e)
      if (d < bestD) {
        bestD = d
        best = e
      }
    }
  }
  if (best) return pt(best)
  // Corners are whole numbers; edge middles have exactly one half.
  const cx = Math.floor(p[0] * 2) / 2
  const cy = Math.floor(p[1] * 2) / 2
  let near: Pt = [Math.round(p[0]), Math.round(p[1])]
  let nearD = Infinity
  for (const x of [cx, cx + 0.5]) {
    for (const y of [cy, cy + 0.5]) {
      const halfX = x % 1 !== 0
      const halfY = y % 1 !== 0
      if (halfX && halfY) continue // the middle of a square is not a wall spot
      const d = dist(p, [x, y])
      if (d < nearD) {
        nearD = d
        near = [x, y]
      }
    }
  }
  return pt(near)
}

/** The spot on any wall or door nearest `p`, if one is within `range` cells. */
export function nearestOnPieces(
  p: Pt,
  walls: Array<{ id: string; a: Pt; b: Pt }>,
  doors: Array<{ id: string; a: Pt; b: Pt }>,
  range: number,
): { id: string; point: Pt; dist: number; isDoor: boolean } | null {
  let best: { id: string; point: Pt; dist: number; isDoor: boolean } | null = null
  const test = (list: Array<{ id: string; a: Pt; b: Pt }>, isDoor: boolean) => {
    for (const w of list) {
      const r = projectOnSegment(p, w.a, w.b)
      if (r.dist <= range && (!best || r.dist < best.dist)) best = { id: w.id, point: pt(r.point), dist: r.dist, isDoor }
    }
  }
  test(walls, false)
  test(doors, true)
  return best
}

// ── Doors and types ─────────────────────────────────────────────────────────

/** Adds a closed door between two points. */
export function addDoor(doors: SceneWallDoor[], a: Pt, b: Pt, gen: IdGen = defaultId): SceneWallDoor[] {
  if (dist(a, b) < END_MARGIN) return doors
  return [...doors, { id: gen('d'), a: pt(a), b: pt(b), open: false }]
}

export function pieceType(data: WallData, id: string): PieceType | null {
  const w = data.walls.find((x) => x.id === id)
  if (w) return w.kind === 'window' ? 'window' : 'wall'
  const d = data.wallDoors.find((x) => x.id === id)
  if (d) return d.secret ? 'secret' : 'door'
  return null
}

/** Changes what a piece is. A wall can become a door and back; the end points stay. */
export function setPieceType(data: WallData, id: string, type: PieceType, gen: IdGen = defaultId): WallData {
  const current = pieceType(data, id)
  if (!current || current === type) return data
  const w = data.walls.find((x) => x.id === id)
  const d = data.wallDoors.find((x) => x.id === id)
  const ends = (w ?? d)!
  if (type === 'wall' || type === 'window') {
    const kindPatch = type === 'window' ? { kind: 'window' as const } : {}
    if (w) return { ...data, walls: data.walls.map((x) => (x.id === id ? { id: x.id, a: x.a, b: x.b, ...kindPatch } : x)) }
    return {
      ...data,
      wallDoors: data.wallDoors.filter((x) => x.id !== id),
      walls: [...data.walls, { id: gen('w'), a: ends.a, b: ends.b, ...kindPatch }],
    }
  }
  const secret = type === 'secret' ? { secret: true as const } : {}
  if (d) {
    const { secret: _s, ...rest } = d
    return { ...data, wallDoors: data.wallDoors.map((x) => (x.id === id ? { ...rest, ...secret } : x)) }
  }
  return {
    ...data,
    walls: data.walls.filter((x) => x.id !== id),
    wallDoors: [...data.wallDoors, { id: gen('d'), a: ends.a, b: ends.b, open: false, ...secret }],
  }
}

/** Sets or clears the locked flag on a door. */
export function setDoorLocked(data: WallData, id: string, locked: boolean): WallData {
  return {
    ...data,
    wallDoors: data.wallDoors.map((d) => {
      if (d.id !== id) return d
      const { locked: _l, ...rest } = d
      return locked ? { ...rest, locked: true } : rest
    }),
  }
}

/** Removes a wall or a door by id. */
export function deletePiece(data: WallData, id: string): WallData {
  return { ...data, walls: data.walls.filter((w) => w.id !== id), wallDoors: data.wallDoors.filter((d) => d.id !== id) }
}

// ── Undo and redo ───────────────────────────────────────────────────────────

export interface History<T> {
  past: T[]
  future: T[]
}
const MAX_STEPS = 100

export const emptyHistory = <T,>(): History<T> => ({ past: [], future: [] })

/** Remember `before` (the state just before an edit). A new edit clears redo. */
export function pushHistory<T>(h: History<T>, before: T): History<T> {
  return { past: [...h.past, before].slice(-MAX_STEPS), future: [] }
}

export function undoHistory<T>(h: History<T>, current: T): { value: T; history: History<T> } | null {
  if (!h.past.length) return null
  return { value: h.past[h.past.length - 1], history: { past: h.past.slice(0, -1), future: [...h.future, current] } }
}

export function redoHistory<T>(h: History<T>, current: T): { value: T; history: History<T> } | null {
  if (!h.future.length) return null
  return { value: h.future[h.future.length - 1], history: { past: [...h.past, current], future: h.future.slice(0, -1) } }
}
