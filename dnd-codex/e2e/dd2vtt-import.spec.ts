import { deflateSync, crc32 } from 'node:zlib'
import { test, expect } from './fixtures'
import type { Page } from '@playwright/test'

// T-246: import a Dungeondraft (.dd2vtt) file through the real screen, see the new map,
// and use the DM-only wall layer. The file is generated here: a small solid picture plus
// a few walls, a door and a light.

function png(width: number, height: number): string {
  const chunk = (type: string, data: Buffer) => {
    const len = Buffer.alloc(4); len.writeUInt32BE(data.length)
    const body = Buffer.concat([Buffer.from(type), data])
    const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(body))
    return Buffer.concat([len, body, crc])
  }
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(width, 0); ihdr.writeUInt32BE(height, 4); ihdr[8] = 8; ihdr[9] = 2
  const row = Buffer.concat([Buffer.from([0]), Buffer.alloc(width * 3, 90)])
  const raw = Buffer.concat(Array.from({ length: height }, () => row))
  const file = Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0)),
  ])
  return file.toString('base64')
}

function dd2vtt(extra: Record<string, unknown> = {}) {
  return {
    format: 0.3,
    resolution: { map_origin: { x: 0, y: 0 }, map_size: { x: 11, y: 8 }, pixels_per_grid: 40 },
    line_of_sight: [[{ x: 1, y: 1 }, { x: 6, y: 1 }, { x: 6, y: 5 }], [{ x: -1, y: -1 }, { x: 12, y: -1 }]],
    portals: [{ position: { x: 3, y: 1 }, bounds: [{ x: 2, y: 1 }, { x: 4, y: 1 }], rotation: 0, closed: true, freestanding: false }],
    lights: [{ position: { x: 3, y: 3 }, range: 4, intensity: 0.5, color: 'ffeccd8b', shadows: true }],
    environment: { baked_lighting: true, ambient_light: 'ffffffff' },
    image: png(440, 320),
    ...extra,
  }
}

async function newCampaign(page: Page): Promise<string> {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/#/')
  await page.getByRole('button', { name: 'Start a campaign' }).click()
  await page.getByPlaceholder('Curse of the Shattered Crown').fill(`Import ${Date.now()}`)
  await page.getByRole('button', { name: 'Create', exact: true }).click()
  await expect(page).toHaveURL(/#\/campaign\/[^/]+/)
  return new URL(page.url()).hash.split('/')[2]
}

const pick = (page: Page, name: string, body: unknown) =>
  page.getByTestId('dd2vtt-file').setInputFiles({ name, mimeType: 'application/json', buffer: Buffer.from(typeof body === 'string' ? body : JSON.stringify(body)) })

test('imports a .dd2vtt file as a new map and draws its walls for the DM', async ({ page, supabaseRequests }) => {
  const cid = await newCampaign(page)
  await page.goto(`/#/campaign/${cid}/battlemap`)
  await page.getByTestId('dd2vtt-open').click()
  await pick(page, 'Tavern_Test.dd2vtt', dd2vtt())
  await expect(page.getByTestId('dd2vtt-summary')).toContainText('Map 11 × 8 squares. 1 wall line, 1 door, 1 light.')
  await expect(page.getByText('Imported lights start switched off.')).toBeVisible()
  await expect(page.locator('#dd2vtt-name')).toHaveValue('Tavern Test')
  await page.getByTestId('dd2vtt-go').click()

  // The new map opens with the right picture, grid and stored data.
  await expect.poll(() => page.evaluate(async () => {
    const { db } = await import(/* @vite-ignore */ '/src/db/db.ts')
    const s = (await db.scenes.toArray())[0]
    return s && { name: s.name, w: s.width, h: s.height, cell: s.grid.cellPx, ox: s.grid.offsetX, walls: s.walls?.length, doors: s.wallDoors?.length, lights: s.lights?.map((l: { on?: boolean }) => l.on), img: !!s.imageId }
  })).toEqual({ name: 'Tavern Test', w: 440, h: 320, cell: 40, ox: 0, walls: 2, doors: 1, lights: [false], img: true })

  // Nothing is drawn until the DM turns the layer on.
  await expect(page.getByTestId('walls-overlay')).toHaveCount(0)
  await page.getByRole('button', { name: 'More actions' }).click()
  await page.getByTestId('walls-toggle').click()
  await expect(page.getByTestId('walls-overlay')).toBeVisible()
  await expect(page.getByTestId('overlay-wall')).toHaveCount(2)
  await expect(page.getByTestId('overlay-light')).toHaveAttribute('data-on', 'false')

  // Clicking the door opens it, and the choice is saved.
  const door = page.getByTestId('overlay-door')
  await expect(door).toHaveAttribute('data-open', 'false')
  await door.dispatchEvent('click')
  await expect(door).toHaveAttribute('data-open', 'true')
  await expect.poll(() => page.evaluate(async () => {
    const { db } = await import(/* @vite-ignore */ '/src/db/db.ts')
    return (await db.scenes.toArray())[0].wallDoors?.[0]?.open
  })).toBe(true)
  expect(supabaseRequests.filter((u) => /shared_scene/.test(u))).toHaveLength(0)
})

test('an image-only file imports and says so', async ({ page }) => {
  const cid = await newCampaign(page)
  await page.goto(`/#/campaign/${cid}/battlemap`)
  await page.getByTestId('dd2vtt-open').click()
  await pick(page, 'Camp.dd2vtt', { format: 0.3, resolution: dd2vtt().resolution, image: png(440, 320) })
  await expect(page.getByTestId('dd2vtt-summary')).toContainText('Image only: no walls, doors or lights.')
  await page.getByTestId('dd2vtt-go').click()
  await expect(page.getByTestId('bm-studio')).toBeVisible()
  // No walls, so there is nothing to toggle.
  await page.getByRole('button', { name: 'More actions' }).click()
  await expect(page.getByTestId('walls-toggle')).toHaveCount(0)
})

test('a bad file shows a plain message and makes no map', async ({ page }) => {
  const cid = await newCampaign(page)
  await page.goto(`/#/campaign/${cid}/battlemap`)
  await page.getByTestId('dd2vtt-open').click()
  await pick(page, 'Broken.dd2vtt', 'this is not json')
  await expect(page.getByTestId('dd2vtt-error')).toContainText('not a Dungeondraft map')
  await expect(page.getByTestId('dd2vtt-go')).toHaveCount(0)
})
