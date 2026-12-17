import type { Id, SceneDoorAnim, SceneWallDoor } from '../db/types'
import { DOOR_IMG_MAX_B64 } from './dd2vtt'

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

/**
 * The doors to send to players: animated doors only, never a secret one, with only the fields
 * players need. A picture over the per-picture cap, or past the total cap, is left out. Null for none.
 */
export function liveDoorsOf(doors: SceneWallDoor[] | undefined): LiveDoor[] | null {
  let used = 0
  const out: LiveDoor[] = []
  for (const d of doors ?? []) {
    if (!d.anim || d.secret) continue
    const size = d.anim.img.length
    if (size > DOOR_IMG_MAX_B64 || used + size > LIVE_DOOR_IMG_TOTAL_B64) continue
    used += size
    out.push({ id: d.id, a: d.a, b: d.b, open: d.open, anim: d.anim })
  }
  return out.length ? out : null
}
