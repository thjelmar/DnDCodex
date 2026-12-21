import type { Id, SceneDoorAnim, SceneWallDoor } from '../db/types'
import { DOOR_IMG_MAX_B64 } from './dd2vtt.ts'

// The door art players get (T-253). Door pictures are map art, so players see them with their open
// or closed state. Nothing else about a wall door goes: no `secret`, no `locked`, no walls, no lights.

/** A door as players receive it. */
export interface LiveDoor {
  id: Id
  a: [number, number]
  b: [number, number]
  open: boolean
  anim: SceneDoorAnim
}

/** Door pictures in one live scene row may add up to this much base64 text. Lower than the import's
 *  600 KB cap: the row also rides every Realtime update, so it stays small (4 doors are about 10 KB). */
export const LIVE_DOOR_IMG_TOTAL_B64 = 300_000

/** True if either end of the door is in, or on the edge of, a square in `seen`. */
function doorSeen(d: SceneWallDoor, seen: Set<string>): boolean {
  return [d.a, d.b].some(([x, y]) => [-0.05, 0.05].some((dx) => [-0.05, 0.05].some((dy) => seen.has(`${Math.floor(x + dx)},${Math.floor(y + dy)}`))))
}

/**
 * The doors to send to players: animated doors only, never a secret one, with only the fields
 * players need. With `seen` (the squares players may know about), a door in an unexplored room stays home. With `seen` (the squares players may know about), a door in an unexplored room stays home. A picture over the per-picture cap, or past the total cap, is left out. Null for none.
 */
export function liveDoorsOf(doors: SceneWallDoor[] | undefined, seen?: Set<string> | null): LiveDoor[] | null {
  let used = 0
  const out: LiveDoor[] = []
  for (const d of doors ?? []) {
    if (!d.anim || d.secret) continue
    if (seen && !doorSeen(d, seen)) continue
    const size = d.anim.img.length
    if (size > DOOR_IMG_MAX_B64 || used + size > LIVE_DOOR_IMG_TOTAL_B64) continue
    used += size
    out.push({ id: d.id, a: d.a, b: d.b, open: d.open, anim: d.anim })
  }
  return out.length ? out : null
}
