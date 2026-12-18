import type { SceneGrid, SceneLightSource, SceneToken, TokenVision } from '../db/types'
import { inPolygon, visibilityPolygon, type Bounds, type Polygon, type Pt, type Seg } from './sight.ts'

// Lighting and senses (T-249), pure and in grid cells. The rules are D&D 5e's: a cell is seen
// with a clear line, and either light on it or a sense that reaches it.

const FT = 5

/** At this darkness or more, a square with no light is dark. Below it, the room light is enough to see. */
export const DARK_FROM = 0.75

export function darknessOf(grid: Pick<SceneGrid, 'light' | 'darkness'>): number {
  const d = grid.darkness ?? (grid.light === 'dark' ? 1 : grid.light === 'dim' ? 0.5 : 0)
  return Math.max(0, Math.min(1, d))
}

/** The old three-step setting nearest to a darkness, so an old client tints about the same. */
export function lightStep(darkness: number): 'bright' | 'dim' | 'dark' {
  return darkness < 0.25 ? 'bright' : darkness < DARK_FROM ? 'dim' : 'dark'
}

export const LIGHT_PRESETS = [
  { id: 'torch', label: 'Torch', brightFt: 20, dimFt: 40, color: '#ffb35c', flicker: true },
  { id: 'lantern', label: 'Lantern', brightFt: 30, dimFt: 60, color: '#ffd58a' },
  { id: 'cantrip', label: 'Light cantrip', brightFt: 20, dimFt: 40, color: '#dbe8ff' },
  { id: 'campfire', label: 'Campfire', brightFt: 20, dimFt: 40, color: '#ff9340', flicker: true },
] as const

/** Magical darkness, the size of the Darkness spell. */
export const DARKNESS_PRESET = { id: 'darkness', label: 'Magical darkness', brightFt: 15, dimFt: 15 } as const

/** A light with its place in cells: placed on the map, or carried by a token. */
export type Glow = Pick<SceneLightSource, 'col' | 'row' | 'brightFt' | 'dimFt' | 'color' | 'kind' | 'flicker'>

/** The lights that shine: the map's switched-on ones, and those carried by tokens players could see. */
export function glowsOf(
  lights: SceneLightSource[] | undefined,
  tokens: Pick<SceneToken, 'col' | 'row' | 'size' | 'light' | 'hidden'>[],
): Glow[] {
  const placed: Glow[] = (lights ?? []).filter((l) => l.on === true)
  const carried: Glow[] = tokens
    .filter((t) => t.light && !t.hidden)
    .map((t) => ({ col: t.col + t.size / 2, row: t.row + t.size / 2, ...t.light! }))
  return [...placed, ...carried]
}

export const radiusCells = (g: Pick<Glow, 'dimFt' | 'brightFt'>) => Math.max(g.dimFt, g.brightFt) / FT

/** Where a light reaches before walls stop it. The box around its radius keeps the math small. */
export function glowPolygon(g: Glow, segments: Seg[], bounds: Bounds): Polygon {
  const r = radiusCells(g) + 0.5
  const box = {
    minX: Math.max(bounds.minX, g.col - r), minY: Math.max(bounds.minY, g.row - r),
    maxX: Math.min(bounds.maxX, g.col + r), maxY: Math.min(bounds.maxY, g.row + r),
  }
  return visibilityPolygon([g.col, g.row], segments, box)
}

/** The "col,row" cells a light covers: center inside its radius with a clear line to it. */
export function glowCells(g: Glow, segments: Seg[], bounds: Bounds): string[] {
  const r = radiusCells(g)
  if (r <= 0 || g.col < bounds.minX || g.col > bounds.maxX || g.row < bounds.minY || g.row > bounds.maxY) return []
  const poly = glowPolygon(g, segments, bounds)
  const out: string[] = []
  for (let c = Math.floor(g.col - r); c <= Math.floor(g.col + r); c++)
    for (let row = Math.floor(g.row - r); row <= Math.floor(g.row + r); row++)
      if (Math.hypot(c + 0.5 - g.col, row + 0.5 - g.row) <= r && inPolygon(poly, c + 0.5, row + 0.5)) out.push(`${c},${row}`)
  return out
}

export interface Lit {
  /** True when the map is dark enough that an unlit square can't be seen. */
  dark: boolean
  lit: Set<string>
  /** Cells inside magical darkness. */
  magic: Set<string>
}

export function litCells(darkness: number, glows: Glow[], cellsOf: (g: Glow) => string[]): Lit {
  const lit = new Set<string>()
  const magic = new Set<string>()
  for (const g of glows) for (const k of cellsOf(g)) (g.kind === 'darkness' ? magic : lit).add(k)
  return { dark: darkness >= DARK_FROM, lit, magic }
}

/** Does this token have any sense that reaches this cell under this light? (Line of sight is checked first.)
 *  `center` is the token's center and `reach` half its size, so ranges count from its edge. */
export function senses(vision: TokenVision | null | undefined, key: string, center: Pt, reach: number, light: Lit): boolean {
  const v = vision ?? {}
  const [c, r] = key.split(',').map(Number)
  const dist = Math.hypot(c + 0.5 - center[0], r + 0.5 - center[1]) - reach
  const within = (ft: number | undefined) => !!ft && dist <= ft / FT
  if (within(v.blindsightFt) || within(v.truesightFt) || within(v.devilsSightFt)) return true
  if (light.magic.has(key)) return false
  if (within(v.darkvisionFt)) return true
  if (v.sightFt !== undefined && !within(v.sightFt)) return false
  return !light.dark || light.lit.has(key)
}
