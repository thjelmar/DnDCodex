import type { Id, SceneToken } from '../db/types'

/**
 * Door tokens (T-217). A door marks a spot on a battle map that leads to another
 * battle map in the same campaign (a building on a town map). This step stores the
 * link only; opening the map and the zoom come later (T-218 onward).
 */

/** What a new door starts with. It is hidden from players until the DM reveals it
 *  with the usual hide switch or eye button. */
export function doorTokenDefaults(): Pick<SceneToken, 'label' | 'icon' | 'kind' | 'hidden'> {
  return { label: 'Door', icon: '🚪', kind: 'door', hidden: true }
}

/** A door can link to any other map, never its own. */
export function canLinkDoorTo(ownSceneId: Id, targetSceneId: Id): boolean {
  return !!targetSceneId && targetSceneId !== ownSceneId
}

/** The patch that links a door to a map, or unlinks it (null or ''). A link to the
 *  door's own map is refused: the patch clears the link instead. */
export function doorLinkPatch(ownSceneId: Id, targetSceneId: Id | null | undefined): Pick<SceneToken, 'doorSceneId'> {
  if (!targetSceneId || !canLinkDoorTo(ownSceneId, targetSceneId)) return { doorSceneId: undefined }
  return { doorSceneId: targetSceneId }
}
