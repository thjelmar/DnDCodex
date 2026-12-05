// Path-aware movement range (T-133). The battle map's range ring uses it for the
// DM and for a player's own-turn ring. A pure function, so it is cheap to test
// and to run on the player's device.
//
// It answers "which cells can this token reach with `squares` of movement,
// walking around walls and paying double for difficult terrain?". On open
// ground it returns the same cells as `ringCells` in `rangeRing.ts`.

import type { RingDiagonals } from './rangeRing'

export interface PathToken {
  /** Top-left cell of the footprint. */
  col: number
  row: number
  /** Footprint in cells (1 = Medium, 2 = Large). */
  size: number
}

export interface PathOptions {
  token: PathToken
  /** Movement in squares (use `ringSquares(speedFt)`). */
  squares: number
  rule?: RingDiagonals
  /** Board size in cells. */
  bounds: { cols: number; rows: number }
  /** Cells nothing can enter, as "col,row" keys. Leave the mover's own cells out. */
  blocked?: Iterable<string>
  /** Difficult cells: entering one doubles the step's cost. */
  difficult?: Iterable<string>
  /** Cells a token may pass through but not stop on (for example allies). */
  noStop?: Iterable<string>
  /** Allow a diagonal step past a blocked corner. Default false: no corner cutting. */
  cornerCutting?: boolean
}

export interface PathResult {
  /** Cost in squares to reach each footprint origin, keyed "col,row". */
  cost: Map<string, number>
  /** Every cell covered by the footprint at a reachable, stoppable origin: what the ring draws. */
  cells: [number, number][]
}

const key = (c: number, r: number) => `${c},${r}`

/** 2D prefix sums over a 0/1 grid, so "any marked cell in this rectangle?" is O(1). */
function prefix(cols: number, rows: number, marks: Iterable<string> | undefined): Int32Array {
  const w = cols + 1
  const p = new Int32Array(w * (rows + 1))
  if (marks) {
    for (const k of marks) {
      const [c, r] = k.split(',').map(Number)
      if (c >= 0 && r >= 0 && c < cols && r < rows) p[(r + 1) * w + c + 1] = 1
    }
  }
  for (let r = 1; r <= rows; r++) {
    for (let c = 1; c <= cols; c++) {
      p[r * w + c] += p[(r - 1) * w + c] + p[r * w + c - 1] - p[(r - 1) * w + c - 1]
    }
  }
  return p
}

export function reachableCells(o: PathOptions): PathResult {
  const { token, squares, bounds } = o
  const rule = o.rule ?? 'standard'
  const { cols, rows } = bounds
  const size = Math.max(1, token.size)
  const result: PathResult = { cost: new Map(), cells: [] }
  if (squares <= 0) return result

  const w = cols + 1
  const blockedP = prefix(cols, rows, o.blocked)
  const diffP = prefix(cols, rows, o.difficult)
  const any = (p: Int32Array, c: number, r: number) =>
    p[(r + size) * w + c + size] - p[r * w + c + size] - p[(r + size) * w + c] + p[r * w + c] > 0
  // A footprint origin is valid when the whole footprint is on the board and clear.
  const fits = (c: number, r: number) =>
    c >= 0 && r >= 0 && c + size <= cols && r + size <= rows && !any(blockedP, c, r)

  // Bucket queue: step costs are 1 to 4, so costs stay small integers and every
  // cell is settled in order without a heap. State = origin and diagonal parity
  // (parity only matters for 5-10-5, where every second diagonal costs 2).
  const states = cols * rows * 2
  const dist = new Int32Array(states).fill(-1)
  const buckets: number[][] = Array.from({ length: squares + 1 }, () => [])
  const idx = (c: number, r: number, par: number) => ((r * cols + c) << 1) | par
  if (token.col < 0 || token.row < 0 || token.col + size > cols || token.row + size > rows) return result
  const start = idx(token.col, token.row, 0)
  dist[start] = 0
  buckets[0].push(start)

  const best = new Map<number, number>() // origin index -> min cost
  for (let d = 0; d <= squares; d++) {
    const bucket = buckets[d]
    for (let i = 0; i < bucket.length; i++) {
      const s = bucket[i]
      if (dist[s] !== d) continue
      const par = s & 1
      const cell = s >> 1
      const c = cell % cols
      const r = (cell - c) / cols
      if (!best.has(cell)) best.set(cell, d)
      for (let dx = -1; dx <= 1; dx++) {
        for (let dy = -1; dy <= 1; dy++) {
          if (!dx && !dy) continue
          const nc = c + dx
          const nr = r + dy
          if (!fits(nc, nr)) continue
          const diagonal = dx !== 0 && dy !== 0
          if (diagonal && !o.cornerCutting && !(fits(c + dx, r) && fits(c, r + dy))) continue
          let step = 1
          let npar = par
          if (diagonal && rule === '5-10-5') {
            step = par ? 2 : 1
            npar = par ^ 1
          }
          if (any(diffP, nc, nr)) step *= 2
          const nd = d + step
          if (nd > squares) continue
          const ns = idx(nc, nr, npar)
          if (dist[ns] === -1 || nd < dist[ns]) {
            dist[ns] = nd
            buckets[nd].push(ns)
          }
        }
      }
    }
  }

  const noStop = new Set(o.noStop ?? [])
  const covered = new Set<number>()
  for (const [cell, d] of best) {
    const c = cell % cols
    const r = (cell - c) / cols
    if (noStop.size) {
      let blockedStop = false
      for (let x = 0; x < size && !blockedStop; x++)
        for (let y = 0; y < size; y++) if (noStop.has(key(c + x, r + y))) { blockedStop = true; break }
      if (blockedStop) continue
    }
    result.cost.set(key(c, r), d)
    for (let x = 0; x < size; x++) for (let y = 0; y < size; y++) covered.add((r + y) * cols + c + x)
  }
  for (const cell of covered) {
    const c = cell % cols
    result.cells.push([c, (cell - c) / cols])
  }
  return result
}

/**
 * The cells the ring draws: `reachableCells`, then clipped to `clip` when given.
 * Players under fog pass the revealed cells, so the ring never hints at what the
 * fog hides.
 */
export function drawnRingCells(o: PathOptions & { clip?: ReadonlySet<string> | null }): [number, number][] {
  const { cells } = reachableCells(o)
  const clip = o.clip
  return clip ? cells.filter(([c, r]) => clip.has(key(c, r))) : cells
}
