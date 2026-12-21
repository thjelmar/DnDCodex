import type { Scene, SceneToken } from '../db/types'
import { cellIsFree } from './tabletop'
import { resolveKind } from './tokenKind'

/**
 * The party walks through a door with the DM (T-221). On enter, the party's tokens leave
 * the map they were on and appear in the door's map. On leave, they go back to the map
 * above, beside the door they came through. Only token positions change: a door is never
 * touched, so a hidden door stays hidden and its link stays DM-only.
 */

type SceneLike = Pick<Scene, 'id' | 'tokens' | 'width' | 'height' | 'grid'>

/** A party token is a visible player character (kind Character, or one a player controls).
 *  Enemies, NPCs, props, doors and hidden tokens stay where they are. */
export function isPartyToken(t: SceneToken): boolean {
  return !t.hidden && resolveKind(t) === 'character'
}

/** Whole cells across and down the board. */
function boardCells(s: SceneLike): { cols: number; rows: number } {
  const g = s.grid
  return {
    cols: Math.max(1, Math.floor((s.width - g.offsetX) / g.cellPx)),
    rows: Math.max(1, Math.floor((s.height - g.offsetY) / g.cellPx)),
  }
}

/** Where the party arrives or returns: the door that links to `otherId` when the map has
 *  one (they stand beside it), else the middle of the bottom edge. */
function anchorFor(s: SceneLike, otherId: string): { col: number; row: number } {
  const door = s.tokens.find((t) => t.kind === 'door' && t.doorSceneId === otherId)
  if (door) return { col: door.col, row: door.row }
  const { cols, rows } = boardCells(s)
  return { col: Math.floor((cols - 1) / 2), row: rows - 1 }
}

/** Put `movers` on free cells as close to the anchor as the board allows, never on top of
 *  another token or one another. A mover that finds no free cell goes on the anchor. */
export function place(base: SceneToken[], movers: SceneToken[], s: SceneLike, anchor: { col: number; row: number }): SceneToken[] {
  const { cols, rows } = boardCells(s)
  const cells: { col: number; row: number; d: number }[] = []
  for (let r = 0; r < rows; r++)
    for (let c = 0; c < cols; c++) cells.push({ col: c, row: r, d: (c - anchor.col) ** 2 + (r - anchor.row) ** 2 })
  cells.sort((a, b) => a.d - b.d || Math.abs(a.row - anchor.row) - Math.abs(b.row - anchor.row) || a.row - b.row || a.col - b.col)
  const all = [...base]
  const placed: SceneToken[] = []
  for (const m of movers) {
    const spot = cells.find((c) => c.col + m.size <= cols && c.row + m.size <= rows && cellIsFree(all, m.id, c.col, c.row, m.size))
    const moved = { ...m, col: spot?.col ?? anchor.col, row: spot?.row ?? anchor.row }
    all.push(moved)
    placed.push(moved)
  }
  return placed
}

export interface PartyMove {
  /** The tokens the map the party left now holds. */
  fromTokens: SceneToken[]
  /** The tokens the map the party reached now holds. */
  toTokens: SceneToken[]
  /** How many tokens moved. */
  moved: number
}

/** Move the party out of `from` and into `to`, beside the door in `to` that links back to
 *  `from` (or at its bottom edge). A token already in `to` with the same id is replaced,
 *  so a round trip never leaves a duplicate. */
export function moveParty(from: SceneLike, to: SceneLike): PartyMove {
  const party = from.tokens.filter(isPartyToken)
  const ids = new Set(party.map((t) => t.id))
  const fromTokens = from.tokens.filter((t) => !ids.has(t.id))
  const toBase = to.tokens.filter((t) => !ids.has(t.id))
  const placed = place(toBase, party, to, anchorFor(to, from.id))
  return { fromTokens, toTokens: [...toBase, ...placed], moved: party.length }
}
