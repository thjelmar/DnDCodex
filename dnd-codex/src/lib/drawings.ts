import type { DrawingShape, SceneDrawing, SceneFog, SceneGrid } from '../db/types'

// Drawing on the battle map (T-268). Pure geometry: thinning a stroke, turning it into an SVG
// path, the eraser's hit test, and what players may receive. Stored points are in grid cells.

type Pt = [number, number]

/** The Draw tool's current setting. */
export interface DrawTool {
  tool: DrawingShape | 'erase'
  color: string
  width: number
}

export const DRAW_COLORS = [
  { name: 'Red', value: '#ef4444' },
  { name: 'Yellow', value: '#facc15' },
  { name: 'Green', value: '#22c55e' },
  { name: 'Blue', value: '#3b82f6' },
  { name: 'White', value: '#ffffff' },
  { name: 'Black', value: '#111827' },
]
export const DRAW_WIDTHS = [
  { name: 'Thin', value: 0.07 },
  { name: 'Thick', value: 0.18 },
]

/** A freehand stroke keeps at most this many points. */
export const MAX_STROKE_POINTS = 400
/** The drawings in one live scene row may be this much JSON text: the row rides every update. */
export const LIVE_DRAWINGS_MAX_CHARS = 150_000
/** A drag shorter than this (in cells) is a tap, not a drawing. */
const MIN_EXTENT = 0.15
/** How far (cells) a thinned stroke may stray from the drawn one. */
const SIMPLIFY_CELLS = 0.03

const round = (n: number) => Math.round(n * 100) / 100

/** Distance from point p to the segment a-b. */
function segDist(p: Pt, a: Pt, b: Pt): number {
  const dx = b[0] - a[0]
  const dy = b[1] - a[1]
  const len2 = dx * dx + dy * dy
  const t = len2 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / len2)) : 0
  return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy)
}

/** Drop points that add nothing (Ramer-Douglas-Peucker). Keeps the ends and the corners. */
export function simplify(pts: Pt[], tolerance: number): Pt[] {
  if (pts.length < 3) return pts
  const keep = new Uint8Array(pts.length)
  keep[0] = keep[pts.length - 1] = 1
  const stack: [number, number][] = [[0, pts.length - 1]]
  while (stack.length) {
    const [from, to] = stack.pop()!
    let worst = tolerance
    let at = -1
    for (let i = from + 1; i < to; i++) {
      const d = segDist(pts[i], pts[from], pts[to])
      if (d > worst) {
        worst = d
        at = i
      }
    }
    if (at >= 0) {
      keep[at] = 1
      stack.push([from, at], [at, to])
    }
  }
  return pts.filter((_, i) => keep[i])
}

/** A drawing from a drag in board pixels, or null when the drag was too small to mean anything. */
export function makeDrawing(
  id: string,
  shape: DrawingShape,
  boardPts: Pt[],
  style: { color: string; width: number },
  grid: SceneGrid,
): SceneDrawing | null {
  if (boardPts.length < 2) return null
  let pts = boardPts.map(([x, y]): Pt => [(x - grid.offsetX) / grid.cellPx, (y - grid.offsetY) / grid.cellPx])
  const first = pts[0]
  if (shape !== 'pen') pts = [first, pts[pts.length - 1]]
  if (!pts.some((p) => Math.hypot(p[0] - first[0], p[1] - first[1]) >= MIN_EXTENT)) return null
  if (shape === 'pen') {
    let tolerance = SIMPLIFY_CELLS
    let thin = simplify(pts, tolerance)
    while (thin.length > MAX_STROKE_POINTS) thin = simplify(pts, (tolerance *= 2))
    pts = thin
  }
  return { id, shape, pts: pts.map(([x, y]) => [round(x), round(y)]), color: style.color, width: style.width }
}

/** The corners of a rectangle, closed. */
const rectRing = ([a, b]: Pt[]): Pt[] => [a, [b[0], a[1]], b, [a[0], b[1]], a]

/** The two barbs of an arrow head, as the line barb, tip, barb. */
function arrowHead([a, b]: Pt[], width: number): Pt[] {
  const len = Math.hypot(b[0] - a[0], b[1] - a[1])
  const size = Math.min(len * 0.5, 0.35 + width * 2)
  const angle = Math.atan2(b[1] - a[1], b[0] - a[0])
  const barb = (turn: number): Pt => [b[0] - size * Math.cos(angle + turn), b[1] - size * Math.sin(angle + turn)]
  return [barb(0.5), b, barb(-0.5)]
}

/** The lines a drawing is made of (not used for circles). */
function lines(d: SceneDrawing): Pt[][] {
  if (d.shape === 'rect') return [rectRing(d.pts)]
  if (d.shape === 'arrow') return [d.pts, arrowHead(d.pts, d.width)]
  return [d.pts]
}

/** SVG path for a drawing, in board pixels. */
export function drawingPath(d: SceneDrawing, grid: SceneGrid): string {
  const x = (v: number) => round(grid.offsetX + v * grid.cellPx)
  const y = (v: number) => round(grid.offsetY + v * grid.cellPx)
  if (d.shape === 'circle') {
    const [c, e] = d.pts
    const r = round(Math.hypot(e[0] - c[0], e[1] - c[1]) * grid.cellPx)
    return `M${x(c[0]) - r} ${y(c[1])}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0`
  }
  return lines(d)
    .map((line) => line.map((p, i) => `${i ? 'L' : 'M'}${x(p[0])} ${y(p[1])}`).join(''))
    .join('')
}

/** True when the eraser at (x, y) in cells, reaching `radius` cells, touches the drawn line. */
export function hitDrawing(d: SceneDrawing, x: number, y: number, radius: number): boolean {
  const reach = radius + d.width / 2
  if (d.shape === 'circle') {
    const [c, e] = d.pts
    return Math.abs(Math.hypot(x - c[0], y - c[1]) - Math.hypot(e[0] - c[0], e[1] - c[1])) <= reach
  }
  return lines(d).some((line) => line.some((p, i) => i > 0 && segDist([x, y], line[i - 1], p) <= reach))
}

/** Does any part of the drawing lie on a revealed square? Sampled every quarter square. */
function onRevealed(d: SceneDrawing, revealed: Set<string>): boolean {
  const seen = (p: Pt) => revealed.has(`${Math.floor(p[0])},${Math.floor(p[1])}`)
  let paths = lines(d)
  if (d.shape === 'circle') {
    const [c, e] = d.pts
    const r = Math.hypot(e[0] - c[0], e[1] - c[1])
    const n = Math.max(8, Math.ceil(2 * Math.PI * r * 4))
    paths = [Array.from({ length: n + 1 }, (_, i): Pt => [c[0] + r * Math.cos((i / n) * 2 * Math.PI), c[1] + r * Math.sin((i / n) * 2 * Math.PI)])]
  }
  return paths.some((line) =>
    line.some((p, i) => {
      if (i === 0) return seen(p)
      const a = line[i - 1]
      const n = Math.max(1, Math.ceil(Math.hypot(p[0] - a[0], p[1] - a[1]) * 4))
      for (let s = 1; s <= n; s++) if (seen([a[0] + ((p[0] - a[0]) * s) / n, a[1] + ((p[1] - a[1]) * s) / n])) return true
      return false
    }),
  )
}

/**
 * The drawings to send to players. Under fog, one lying wholly on covered squares stays home,
 * so it can't be read from the network. Past the size cap the oldest go first. Null for none.
 */
export function liveDrawingsOf(drawings: SceneDrawing[] | null | undefined, fog: SceneFog | null | undefined): SceneDrawing[] | null {
  const revealed = fog?.enabled ? new Set(fog.revealed) : null
  const out: SceneDrawing[] = []
  let used = 2
  for (const d of [...(drawings ?? [])].reverse()) {
    if (revealed && !onRevealed(d, revealed)) continue
    used += JSON.stringify(d).length + 1
    if (used > LIVE_DRAWINGS_MAX_CHARS) break
    out.unshift(d)
  }
  return out.length ? out : null
}
