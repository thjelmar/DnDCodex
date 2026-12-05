import type { SceneToken } from '../db/types'
import { footprint } from './terrain'
import { resolveKind } from './tokenKind'

// What stands in a moving token's way (T-133). Props marked `blocks` block, props
// marked `difficult` cost double, and creatures block or let the mover pass by
// side: allies can be passed through but not stopped on, enemies block.

/**
 * A token's side for movement. `party` is a PC, player-controlled or friendly
 * token; `foe` an enemy; `prop` an object (only its terrain markers count);
 * `unknown` a creature whose side the viewer can't tell (treated as an ally).
 */
export type MoveSide = 'party' | 'foe' | 'prop' | 'unknown'

export interface ObstacleToken {
  id: string
  col: number
  row: number
  size: number
  w?: number
  h?: number
  terrain?: SceneToken['terrain']
  side: MoveSide
}

export interface RingObstacles {
  blocked: string[]
  difficult: string[]
  noStop: string[]
}

/** The DM's view of a token's side, from its inspector kind (`resolveKind`). */
export function dmSide(t: SceneToken, combatant?: { isPC: boolean } | null): MoveSide {
  const kind = resolveKind(t, combatant)
  if (kind === 'character' || kind === 'npc') return 'party'
  if (kind === 'enemy') return 'foe'
  return 'prop'
}

/**
 * A player's view of a token's side, from the privacy-filtered live payload:
 * player-controlled tokens and tokens whose HP players may see are allies; a
 * token in combat without visible HP is an enemy. Anything else is `unknown`.
 */
export function playerSide(t: { controlledBy?: string | null; combat?: { hp?: number | null } | null }): MoveSide {
  if (t.controlledBy) return 'party'
  if (t.combat) return t.combat.hp != null ? 'party' : 'foe'
  return 'unknown'
}

/** Blocked, difficult and pass-only cells for `mover`, as "col,row" keys. */
export function ringObstacles(mover: ObstacleToken, others: ObstacleToken[]): RingObstacles {
  const own = new Set<string>()
  for (let x = 0; x < mover.size; x++) for (let y = 0; y < mover.size; y++) own.add(`${mover.col + x},${mover.row + y}`)
  const out: RingObstacles = { blocked: [], difficult: [], noStop: [] }
  const add = (list: string[], t: ObstacleToken, w: number, h: number) => {
    for (let x = 0; x < w; x++)
      for (let y = 0; y < h; y++) {
        const k = `${t.col + x},${t.row + y}`
        if (!own.has(k)) list.push(k)
      }
  }
  const sided = mover.side === 'party' || mover.side === 'foe'
  for (const t of others) {
    if (t.id === mover.id) continue
    if (t.terrain?.blocks || t.terrain?.difficult) {
      const fp = footprint(t)
      add(t.terrain.blocks ? out.blocked : out.difficult, t, fp.w, fp.h)
      continue
    }
    if (t.side === 'prop') continue
    const enemy = sided && (t.side === 'party' || t.side === 'foe') && t.side !== mover.side
    add(enemy ? out.blocked : out.noStop, t, t.size, t.size)
  }
  return out
}
