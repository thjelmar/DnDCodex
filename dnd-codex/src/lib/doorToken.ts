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

/** The maps the DM walked through by opening doors, oldest first. The map on screen is
 *  not in the list. Leave pops the last one, so any number of levels works (T-218). */
export type DoorTrail = Id[]

export interface DoorStep {
  /** The map to show next. */
  sceneId: Id
  /** The trail after the step. */
  trail: DoorTrail
}

/** How many doors deep the DM can go (T-222). The trail holds one map per level, so the
 *  limit is the trail's length. A town > tavern > cellar walk is two levels. */
export const MAX_DOOR_DEPTH = 8

/** The plain message the DM sees when a door would go past the limit. Players never get it. */
export const DEPTH_LIMIT_MESSAGE = `You're ${MAX_DOOR_DEPTH} doors deep, which is as far as doors go. Use Leave to go back up before you open another door.`

export function atDoorDepthLimit(trail: DoorTrail): boolean {
  return trail.length >= MAX_DOOR_DEPTH
}

/** What a door's link is: 'none' (no link), 'ok', or 'missing' (the map was deleted, or the
 *  link points at the door's own map). A missing link shows as unlinked and opens nothing. */
export type DoorLinkState = 'none' | 'ok' | 'missing'

export function doorLinkState(token: Pick<SceneToken, 'doorSceneId'>, ownSceneId: Id, sceneIds: Id[]): DoorLinkState {
  if (!token.doorSceneId) return 'none'
  if (token.doorSceneId === ownSceneId || !sceneIds.includes(token.doorSceneId)) return 'missing'
  return 'ok'
}

/** The map a door opens, or null when it does nothing: not a door, not linked, linked to
 *  its own map, or linked to a map that no longer exists. */
export function doorTarget(token: Pick<SceneToken, 'kind' | 'doorSceneId'>, ownSceneId: Id, sceneIds: Id[]): Id | null {
  if (token.kind !== 'door' || !token.doorSceneId) return null
  if (!canLinkDoorTo(ownSceneId, token.doorSceneId)) return null
  return sceneIds.includes(token.doorSceneId) ? token.doorSceneId : null
}

/** Open a door: the map on screen goes onto the trail and the linked map shows. A cycle
 *  (A links B, B links A) is fine: each open adds one level and each leave removes one. */
export function enterDoor(
  trail: DoorTrail,
  ownSceneId: Id,
  token: Pick<SceneToken, 'kind' | 'doorSceneId'>,
  sceneIds: Id[],
): DoorStep | null {
  const target = doorTarget(token, ownSceneId, sceneIds)
  if (atDoorDepthLimit(trail)) return null
  return target ? { sceneId: target, trail: [...trail, ownSceneId] } : null
}

/** Leave the map on screen and go back one level. Maps deleted since are skipped. Null
 *  when there is nowhere to go back to. */
export function leaveDoor(trail: DoorTrail, sceneIds: Id[]): DoorStep | null {
  const rest = [...trail]
  while (rest.length) {
    const back = rest.pop()!
    if (sceneIds.includes(back)) return { sceneId: back, trail: rest }
  }
  return null
}

/** The cell a zoom starts from, or null for the middle of the map. */
export interface DoorOrigin { col: number; row: number }

/** Where the party left the parent map: the door there that leads to `childId`. Null when
 *  that door is gone (the zoom then starts from the middle). */
export function leaveOrigin(parentTokens: Pick<SceneToken, 'kind' | 'doorSceneId' | 'col' | 'row'>[], childId: Id): DoorOrigin | null {
  const door = parentTokens.find((t) => t.kind === 'door' && t.doorSceneId === childId)
  return door ? { col: door.col, row: door.row } : null
}
