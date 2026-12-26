import { dataUrlToBlob } from './dataUrl'
import { supabase } from './supabase'

// Battle-map images in Supabase Storage (migration 0021, private bucket
// `battlemaps`). Only the SHARING path uses this: the DM uploads the binary and
// players download it via the bucket's member-read RLS. The DM's own board still
// renders from the local Dexie data URL, and the records sync is unchanged — so
// this is isolated to live sharing (the v1a split).
//
// Path convention `<campaignId>/<imageId>.webp` matters: the bucket policies read
// campaign membership from the first path segment.

const BUCKET = 'battlemaps'

export function mapObjectPath(campaignId: string, imageId: string): string {
  return `${campaignId}/${imageId}.webp`
}

/** Upload a map's binary (from its data URL) to the bucket. Idempotent per path. */
export async function uploadMapImage(campaignId: string, imageId: string, dataUrl: string): Promise<string> {
  if (!supabase) throw new Error('Not signed in.')
  const blob = dataUrlToBlob(dataUrl)
  const path = mapObjectPath(campaignId, imageId)
  const { error } = await supabase.storage.from(BUCKET).upload(path, blob, {
    upsert: true,
    contentType: blob.type || 'image/webp',
  })
  if (error) throw new Error(error.message)
  return path
}

/** Download a shared map and return an object URL (caller revokes it). */
export async function downloadMapObjectUrl(path: string): Promise<string | null> {
  if (!supabase) return null
  const { data, error } = await supabase.storage.from(BUCKET).download(path)
  if (error || !data) return null
  return URL.createObjectURL(data)
}

/** Download a map as a base64 data URL, for caching back into local Dexie (so a
 *  device that pulled the record without base64 has the map offline thereafter). */
export async function downloadMapDataUrl(path: string): Promise<string | null> {
  if (!supabase) return null
  const { data, error } = await supabase.storage.from(BUCKET).download(path)
  if (error || !data) return null
  return await blobToDataUrl(data)
}

// "My maps" images (T-231, migration 0058): a second private bucket, readable and writable
// only by its owner. Path convention `<userId>/<mapId>.webp`; the policies gate on the folder.
const MY_MAPS_BUCKET = 'my-maps'

const myMapObjectPath = (userId: string, mapId: string) => `${userId}/${mapId}.webp`

export async function uploadMyMapImage(userId: string, mapId: string, dataUrl: string): Promise<void> {
  if (!supabase) throw new Error('Not signed in.')
  const blob = dataUrlToBlob(dataUrl)
  const { error } = await supabase.storage
    .from(MY_MAPS_BUCKET)
    .upload(myMapObjectPath(userId, mapId), blob, { upsert: true, contentType: blob.type || 'image/webp' })
  if (error) throw new Error(error.message)
}

/** The image as a data URL, or null when it can't be fetched (offline, or not uploaded yet). */
export async function downloadMyMapDataUrl(userId: string, mapId: string): Promise<string | null> {
  if (!supabase) return null
  const { data, error } = await supabase.storage.from(MY_MAPS_BUCKET).download(myMapObjectPath(userId, mapId))
  if (error || !data) return null
  return await blobToDataUrl(data)
}

/** Best-effort: an object left behind is private and unused. */
export async function deleteMyMapImage(userId: string, mapId: string): Promise<void> {
  if (!supabase) return
  await supabase.storage.from(MY_MAPS_BUCKET).remove([myMapObjectPath(userId, mapId)])
}

function blobToDataUrl(blob: Blob): Promise<string | null> {
  return new Promise((resolve) => {
    const reader = new FileReader()
    reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : null)
    reader.onerror = () => resolve(null)
    reader.readAsDataURL(blob)
  })
}

/** File names in one campaign's folder, a page at a time. Throws so a delete can retry. */
export async function listCampaignMapFiles(campaignId: string, limit: number, offset: number): Promise<string[]> {
  if (!supabase) return []
  const { data, error } = await supabase.storage.from(BUCKET).list(campaignId, { limit, offset })
  if (error) throw new Error(error.message)
  return (data ?? []).map((f) => f.name)
}

/** Remove several map objects. Unlike `deleteMapImage`, a failure throws. */
export async function deleteMapImages(paths: string[]): Promise<void> {
  if (!supabase) return
  const { error } = await supabase.storage.from(BUCKET).remove(paths)
  if (error) throw new Error(error.message)
}

/** Remove a map object (e.g. one the DM replaced). Best-effort. */
export async function deleteMapImage(path: string): Promise<void> {
  if (!supabase) return
  await supabase.storage.from(BUCKET).remove([path])
}
