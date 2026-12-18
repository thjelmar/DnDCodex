import { db } from '../db/db'
import { createScene, deleteMyMap } from '../db/repo'
import type { Id, MyMap, MyMapImage, Scene, SceneGrid } from '../db/types'
import { canSeeMyMap } from './accountScope'
import { isDemo } from './demo'
import { makeThumbnail, processImageFile, type ProcessedImage } from './image'
import { importMapImage } from './mapImport'
import { enqueueGlobalPut } from './globalSyncQueue'
import { deleteMyMapImage, downloadMyMapDataUrl, uploadMyMapImage } from './mapStorage'
import { MAP_MAX_DIM, normalizeOffset, round2 } from './tabletop'

// "My maps" (T-231): the user's own battle maps, in no campaign. The entry (name, grid) is
// local-first and follows the account through `user_records`; the image is kept per device and
// copied through the private `my-maps` bucket. Without that bucket (migration 0058 not run,
// offline, signed out) everything still works on this device.

const THUMB_PX = 480

/** Hidden in the demo, like other write features. */
export function myMapsAvailable(): boolean {
  return !isDemo()
}

export function processMyMapFile(file: File): Promise<ProcessedImage> {
  return processImageFile(file, MAP_MAX_DIM)
}

export async function makeMyMapThumb(dataUrl: string): Promise<string> {
  return (await makeThumbnail(dataUrl, THUMB_PX)).dataUrl
}

/** A grid with a sane square size and offsets inside one square. */
export function cleanGrid(grid: SceneGrid): SceneGrid {
  const cellPx = round2(Math.max(8, grid.cellPx))
  return {
    ...grid,
    cellPx,
    offsetX: round2(normalizeOffset(grid.offsetX, cellPx)),
    offsetY: round2(normalizeOffset(grid.offsetY, cellPx)),
  }
}

let queue: Promise<void> = Promise.resolve()

/**
 * Brings this device's images in line with the entries: drops images whose entry was deleted,
 * uploads ones the account doesn't have yet, and downloads ones this device lacks.
 * Best-effort: a failure leaves things as they were, and the next call tries again.
 */
export function syncMyMapImages(userId: Id): Promise<void> {
  if (!myMapsAvailable()) return Promise.resolve()
  // One pass at a time, and a call made during a pass gets its own, so a map saved meanwhile is sent.
  queue = queue.then(() => run(userId)).catch(() => {})
  return queue
}

async function run(userId: Id): Promise<void> {
  const imageIds = await db.myMapImages.toCollection().primaryKeys()
  for (const id of imageIds) {
    const map = await db.myMaps.get(id)
    if (!map) {
      await db.myMapImages.delete(id)
      continue
    }
    if (!canSeeMyMap(map, userId)) continue // another account's (T-239)
    const img = await db.myMapImages.get(id)
    if (!img || img.uploadedFor === userId) continue
    try {
      await uploadMyMapImage(userId, id, img.dataUrl)
      await db.myMapImages.update(id, { uploadedFor: userId })
      await db.myMaps.update(id, { ownerId: userId })
      // An entry made while signed out on a device that had synced before was never queued;
      // send it along with its image.
      await enqueueGlobalPut('myMaps', id)
    } catch {
      /* stays on this device; retried next time */
    }
  }
  for (const map of await db.myMaps.toArray()) {
    if (canSeeMyMap(map, userId)) await loadMyMapImage(map.id, userId)
  }
}

/** This device's image for an entry, fetching it from the account when missing. */
export async function loadMyMapImage(id: Id, userId: Id | null): Promise<MyMapImage | null> {
  const local = await db.myMapImages.get(id)
  if (local) return local
  if (!userId) return null
  const dataUrl = await downloadMyMapDataUrl(userId, id).catch(() => null)
  if (!dataUrl) return null
  const img: MyMapImage = { id, dataUrl, thumbUrl: await makeMyMapThumb(dataUrl), uploadedFor: userId }
  await db.myMapImages.put(img)
  return img
}

export async function removeMyMap(id: Id, userId: Id | null): Promise<void> {
  await deleteMyMap(id)
  if (userId) await deleteMyMapImage(userId, id).catch(() => {})
}

/**
 * Copies an entry into a campaign as an ordinary image + battle map. The copy owns its own
 * image record, so editing or deleting the entry never touches it. Nothing is shown to players.
 */
export async function addMyMapToCampaign(id: Id, campaignId: Id, userId: Id | null): Promise<Scene> {
  const map: MyMap | undefined = await db.myMaps.get(id)
  if (!map) throw new Error('That map is no longer in My maps.')
  const img = await loadMyMapImage(id, userId)
  if (!img) {
    throw new Error(
      "This map's image isn't on this device yet. Sign in on the device you uploaded it from, open My maps there, then try again.",
    )
  }
  const copy = await importMapImage(campaignId, {
    name: map.name,
    mime: map.mime,
    dataUrl: img.dataUrl,
    width: map.width,
    height: map.height,
    bytes: map.bytes,
  })
  return createScene(campaignId, {
    name: map.name,
    imageId: copy.id,
    width: map.width,
    height: map.height,
    grid: { ...map.grid },
    tokens: [],
  })
}
