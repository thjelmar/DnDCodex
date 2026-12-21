import type { Scene } from '../db/types'

// Floors of one building (T-274). A floor is an ordinary battle map. Maps that share a
// `floorGroupId` are floors of one building. These helpers only compute; the screens save.

type FloorScene = Pick<Scene, 'id' | 'floorGroupId' | 'floorLabel' | 'floorOrder'> & { createdAt?: string }

/** Label for the floor at this position when nobody named it: "Ground floor", "Floor 2", ... */
export function defaultFloorLabel(index: number): string {
  return index === 0 ? 'Ground floor' : `Floor ${index + 1}`
}

/** The floors that share `scene`'s group, lowest first. A map with no group is its own only floor. */
export function floorsOf<T extends FloorScene>(scene: T, all: readonly T[]): T[] {
  const gid = scene.floorGroupId
  if (!gid) return [scene]
  const group = all.filter((s) => s.floorGroupId === gid)
  if (!group.some((s) => s.id === scene.id)) group.push(scene)
  return group.sort((a, b) => (a.floorOrder ?? 0) - (b.floorOrder ?? 0) || (a.createdAt ?? '').localeCompare(b.createdAt ?? ''))
}

/** The label the switcher shows for a floor. */
export function floorName<T extends FloorScene>(scene: T, floors: readonly T[]): string {
  return scene.floorLabel?.trim() || defaultFloorLabel(Math.max(0, floors.findIndex((s) => s.id === scene.id)))
}

export interface FloorFields { floorGroupId: string; floorLabel: string; floorOrder: number }

/** What to save when `current` gets another floor: the new floor's fields, plus the fields
 *  to put on `current` when it was not in a group yet (otherwise null). */
export function planAddFloor<T extends FloorScene>(
  current: T,
  all: readonly T[],
  label: string,
  newGroupId: () => string = () => crypto.randomUUID(),
): { currentPatch: FloorFields | null; newFloor: FloorFields } {
  const floors = floorsOf(current, all)
  const groupId = current.floorGroupId ?? newGroupId()
  const next = Math.max(-1, ...floors.map((f) => f.floorOrder ?? 0)) + 1
  const order = current.floorGroupId ? next : 1
  const currentPatch = current.floorGroupId
    ? null
    : { floorGroupId: groupId, floorLabel: current.floorLabel?.trim() || defaultFloorLabel(0), floorOrder: 0 }
  return { currentPatch, newFloor: { floorGroupId: groupId, floorLabel: label.trim() || defaultFloorLabel(floors.length), floorOrder: order } }
}

/** New order numbers after moving floor `id` one step up (earlier) or down (later), or null when it can't move. */
export function planMoveFloor<T extends FloorScene>(floors: readonly T[], id: string, dir: -1 | 1): { id: string; floorOrder: number }[] | null {
  const i = floors.findIndex((f) => f.id === id)
  const j = i + dir
  if (i < 0 || j < 0 || j >= floors.length) return null
  const ids = floors.map((f) => f.id)
  ;[ids[i], ids[j]] = [ids[j], ids[i]]
  return ids.map((fid, order) => ({ id: fid, floorOrder: order }))
}

/** What to save when `id` leaves its group. A group left with one floor dissolves, so a map
 *  never shows a switcher with a single floor. Fields set to undefined are removed. */
export function planRemoveFloor<T extends FloorScene>(floors: readonly T[], id: string): { id: string; patch: Partial<Scene> }[] {
  const none = { floorGroupId: undefined, floorLabel: undefined, floorOrder: undefined }
  const rest = floors.filter((f) => f.id !== id)
  const out: { id: string; patch: Partial<Scene> }[] = [{ id, patch: none }]
  if (rest.length === 1) out.push({ id: rest[0].id, patch: none })
  else rest.forEach((f, order) => out.push({ id: f.id, patch: { floorOrder: order } }))
  return out
}
