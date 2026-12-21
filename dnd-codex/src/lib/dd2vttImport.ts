import { createScene } from '../db/repo'
import type { Scene } from '../db/types'
import { base64ToBlob, type Dd2vttMap } from './dd2vtt'
import { processImageFile } from './image'
import { importMapImage } from './mapImport'
import { MAP_MAX_DIM } from './tabletop'

/** A map name from a file name: "Tavern Interior.dd2vtt" becomes "Tavern Interior". */
export function nameFromFile(fileName: string): string {
  return fileName.replace(/\.(dd2vtt|json)$/i, '').replace(/[_]+/g, ' ').trim().slice(0, 80) || 'Imported map'
}

/**
 * Makes a new battle map from a parsed Dungeondraft file (T-246): the picture (scaled to the
 * map size limit and stored like any uploaded map), the grid lined up with the picture's
 * corner, and the walls, doors and lights. Lights arrive switched off.
 */
export async function createSceneFromDd2vtt(
  campaignId: string,
  name: string,
  map: Dd2vttMap,
  onStep: (step: 'converting' | 'saving') => void = () => {},
  floor?: { floorGroupId: string; floorLabel: string; floorOrder: number },
): Promise<Scene> {
  onStep('converting')
  const blob = base64ToBlob(map.imageBase64, map.imageMime)
  const processed = await processImageFile(new File([blob], `${name}.png`, { type: map.imageMime }), MAP_MAX_DIM)
  onStep('saving')
  const img = await importMapImage(campaignId, {
    name: `${name}.webp`,
    mime: processed.mime,
    dataUrl: processed.dataUrl,
    width: processed.width,
    height: processed.height,
    bytes: processed.bytes,
  })
  // The picture spans the whole map, so one cell is the picture's width over the columns.
  // That stays right after a downscale. Dungeondraft's grid starts at the corner.
  const cellPx = processed.width / map.cols
  return createScene(campaignId, {
    name,
    imageId: img.id,
    width: processed.width,
    height: processed.height,
    grid: { cellPx: Math.round(cellPx * 1000) / 1000, offsetX: 0, offsetY: 0, show: true, color: '#000000' },
    walls: map.walls,
    wallDoors: map.wallDoors,
    lights: map.lights,
    ...floor,
  })
}
