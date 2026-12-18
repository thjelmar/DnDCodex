// The demo's walls-and-doors battle map (T-257): the owner's own Dungeondraft map with three
// animated doors. Load this module with `await import(...)`, only in the demo, so its door
// pictures and the map picture stay out of the main bundle.
import lodgeUrl from '../assets/demo-lodge.webp?url'
import { liveDoorsOf } from '../lib/liveDoors'
import type { DatabaseSnapshot } from '../db/types'
import type { Scene, SceneGrid, SceneToken, StoredImage } from '../db/types'
import { LODGE_COLS, LODGE_DOORS, LODGE_LIGHTS, LODGE_ROWS, LODGE_WALLS } from './demoLodgeMap'

export { lodgeUrl }
/** The map file has every light off; the demo shows them lit and flickering (T-260). */
const LIGHTS = LODGE_LIGHTS.map((l) => ({ ...l, on: true, flicker: true }))
/** What the demo's fake DM works sight out from (automatic fog). */
export const LODGE_SIGHT = { walls: LODGE_WALLS, wallDoors: LODGE_DOORS, lights: LIGHTS }
/** What the demo player gets: door art and open state only, as in a real live session. */
export const LODGE_LIVE_DOORS = liveDoorsOf(LODGE_DOORS)

export const LODGE_SCENE_ID = 'demo-scene-lodge'
export const LODGE_IMG_ID = 'demo-img-lodge'
export const LODGE_NAME = 'The Thornwood Lodge'
const CELL = 70
export const LODGE_WIDTH = LODGE_COLS * CELL
export const LODGE_HEIGHT = LODGE_ROWS * CELL
export const LODGE_GRID: SceneGrid = { cellPx: CELL, offsetX: 0, offsetY: 0, show: true, color: '#000000', lighting: true, light: 'dim', darkness: 0.65 }

function tok(id: string, label: string, color: string, col: number, row: number, kind: SceneToken['kind']): SceneToken {
  return { id: `demo-tok-lodge-${id}`, label, color, col, row, size: 1, kind }
}

async function toDataUrl(url: string): Promise<{ dataUrl: string; bytes: number }> {
  const res = await fetch(url)
  if (!res.ok) throw new Error(`The demo map picture did not load (${res.status}).`)
  const blob = await res.blob()
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result as string)
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(new Blob([blob], { type: 'image/webp' }))
  })
  return { dataUrl, bytes: blob.size }
}

/** The demo seed plus the lodge map, with its picture stored like an uploaded one. */
export async function withLodge(base: DatabaseSnapshot, campaignId: string, stamp: string): Promise<DatabaseSnapshot> {
  const image: StoredImage = {
    id: LODGE_IMG_ID,
    campaignId,
    name: 'thornwood-lodge.webp',
    mime: 'image/webp',
    ...(await toDataUrl(lodgeUrl)),
    width: LODGE_WIDTH,
    height: LODGE_HEIGHT,
    createdAt: stamp,
    updatedAt: stamp,
  }
  const scene: Scene = {
    id: LODGE_SCENE_ID,
    campaignId,
    name: LODGE_NAME,
    imageId: LODGE_IMG_ID,
    width: LODGE_WIDTH,
    height: LODGE_HEIGHT,
    grid: LODGE_GRID,
    tokens: [
      tok('vara', 'Vara', '#14b8a6', 8, 12, 'character'),
      tok('pip', 'Pip', '#eab308', 10, 12, 'character'),
      tok('thug', 'Thug', '#b91c1c', 18, 2, 'enemy'),
    ],
    walls: LODGE_WALLS,
    wallDoors: LODGE_DOORS,
    lights: LIGHTS,
    createdAt: stamp,
    updatedAt: stamp,
  }
  return { ...base, images: [...(base.images ?? []), image], scenes: [...(base.scenes ?? []), scene] }
}
