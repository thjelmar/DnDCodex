import type { Scene, SceneToken } from '../db/types'
import { place } from './doorParty'

// Moving a token between floors (T-274). Kept apart from floors.ts so that file stays pure data.

/** Put `token` on the target floor at the same grid cell, or the nearest free one. Floors
 *  keep their own groups, so the token's monster group is cleared. */
export function placeOnFloor(target: Pick<Scene, 'id' | 'tokens' | 'width' | 'height' | 'grid'>, token: SceneToken): SceneToken[] {
  const [placed] = place(target.tokens.filter((t) => t.id !== token.id), [{ ...token, groupId: null }], target, { col: token.col, row: token.row })
  return [...target.tokens.filter((t) => t.id !== token.id), placed]
}
