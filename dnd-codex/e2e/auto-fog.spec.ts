import { deflateSync, crc32 } from 'node:zlib'
import { test, expect } from './fixtures'
import type { Page } from '@playwright/test'

// T-248: automatic fog from the party's line of sight.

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

// An 11 × 8 map split by a wall at x = 5. The wall runs right under the door, as imports often do.
const MAP = {
  format: 0.3,
  resolution: { map_origin: { x: 0, y: 0 }, map_size: { x: 11, y: 8 }, pixels_per_grid: 40 },
  line_of_sight: [[{ x: 5, y: 0 }, { x: 5, y: 8 }]],
  portals: [{ position: { x: 5, y: 3.5 }, bounds: [{ x: 5, y: 3 }, { x: 5, y: 4 }], rotation: 0, closed: true, freestanding: false }],
  image: png(440, 320),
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


const scene = (page: Page) => page.evaluate(async () => {
  const { db } = await import(/* @vite-ignore */ '/src/db/db.ts')
  return JSON.parse(JSON.stringify((await db.scenes.toArray())[0]))
})
const revealed = async (page: Page): Promise<string[]> => (await scene(page)).fog?.revealed ?? []
const beyond = (page: Page) => expect.poll(async () => (await revealed(page)).filter((k) => Number(k.split(',')[0]) >= 5).length)
const token = (page: Page, label: string) => page.locator('.tabletop-token > title', { hasText: new RegExp('^' + label + '$') })

async function setup(page: Page) {
  const cid = await newCampaign(page)
  await page.goto(`/#/campaign/${cid}/battlemap`)
  await page.getByTestId('dd2vtt-open').click()
  await pick(page, 'Keep.dd2vtt', MAP)
  await page.getByTestId('dd2vtt-go').click()
  await expect(page.getByTestId('bm-studio')).toBeVisible()
  await page.evaluate(async () => {
    const { db } = await import(/* @vite-ignore */ '/src/db/db.ts')
    const s = (await db.scenes.toArray())[0]
    await db.scenes.update(s.id, { tokens: [
      { id: 'v', label: 'Vara', color: '#14b8a6', col: 2, row: 3, size: 1, kind: 'character' },
      { id: 'g', label: 'Goblin', color: '#b91c1c', col: 8, row: 3, size: 1, kind: 'enemy' },
    ] })
  })
  await page.reload()
  await page.locator('.battlemap-maps .list-row', { hasText: 'Keep' }).click()
  await expect(page.getByTestId('bm-studio')).toBeVisible()
}

async function preview(page: Page, on: boolean) {
  await page.getByRole('group', { name: 'View' }).getByRole('button', { name: on ? 'Preview as player' : 'Edit' }).click()
}

test('reveals what the party sees, opens up with a door, and hides what it can no longer see', async ({ page }) => {
  test.setTimeout(90_000)
  await setup(page)
  await page.getByTestId('tool-fog').click()
  await page.getByTestId('fog-auto').check()
  await expect.poll(async () => (await revealed(page)).length).toBe(40)
  await beyond(page).toBe(0)

  // Open the door from the board: the wall under it no longer blocks the doorway.
  await page.getByRole('button', { name: 'More actions' }).click()
  await page.getByTestId('walls-toggle').click()
  await page.getByRole('button', { name: /^Door, closed/ }).dispatchEvent('click')
  await beyond(page).toBeGreaterThan(0)
  expect(await revealed(page)).toContain('8,3')
  await preview(page, true)
  await expect(token(page, 'Goblin')).toHaveCount(1)
  await preview(page, false)

  // Close it again: the far room stays explored, but the goblin is out of sight.
  await page.getByRole('button', { name: /^Door, open/ }).dispatchEvent('click')
  expect(await revealed(page)).toContain('8,3')
  await preview(page, true)
  await expect(token(page, 'Goblin')).toHaveCount(0)
  await expect(token(page, 'Vara')).toHaveCount(1)
  await preview(page, false)

  // Reset forgets the far room and keeps what the party sees now.
  await page.getByTestId('tool-fog').click()
  await page.getByTestId('fog-reset').click()
  await expect.poll(async () => (await revealed(page)).length).toBe(40)

  // Paused: opening the door reveals nothing. Unpaused: it does.
  await page.getByTestId('fog-pause').click()
  await page.getByRole('button', { name: /^Door, closed/ }).dispatchEvent('click')
  await expect.poll(async () => (await scene(page)).wallDoors[0].open).toBe(true)
  await beyond(page).toBe(0)
  await page.getByTestId('fog-pause').click()
  await beyond(page).toBeGreaterThan(0)

  // What players are sent: fog with its two flags, and no walls or doors.
  const row = await page.evaluate(async () => {
    const load = (u: string) => import(/* @vite-ignore */ u)
    const { db } = await load('/src/db/db.ts')
    const dm = await load('/src/pages/useDmLiveScene.ts')
    const live = await load('/src/auth/liveScene.ts')
    const s = (await db.scenes.toArray())[0]
    return JSON.stringify(live.sceneToRow(dm.liveSceneOf('c1', { ...s, sceneId: s.id })))
  })
  expect(row).toContain('"auto":true')
  expect(row).not.toMatch(/"walls"|"wallDoors"|"wall_doors"/)
})

test('dragging a party token reveals the room it is dragged into', async ({ page }) => {
  await setup(page)
  await page.getByTestId('tool-fog').click()
  await page.getByTestId('fog-auto').check()
  await page.getByTestId('tool-select').click()
  await beyond(page).toBe(0)
  const box = (await page.locator('.tabletop-board').boundingBox())!
  const at = (col: number, row: number) => [box.x + ((col * 40) / 440) * box.width, box.y + ((row * 40) / 320) * box.height] as const
  await page.mouse.move(...at(2.5, 3.5))
  await page.mouse.down()
  await page.mouse.move(...at(7.5, 6.5), { steps: 5 })
  await beyond(page).toBeGreaterThan(0)
  await page.mouse.up()
})

test('the demo player sees the lodge through automatic fog', async ({ page, supabaseRequests }) => {
  await page.goto('/#/')
  await page.getByRole('button', { name: 'Try the live demo' }).click()
  await page.getByTestId('demo-player-entry').click()
  await page.getByTestId('demo-controls-toggle').click()
  await page.getByTestId('demo-map-doors').click()
  // Lighting hides what the party can't see on its own (T-260); this test is about the fog alone.
  await page.getByTestId('demo-lighting').click()
  const goblin = token(page, 'Goblin')
  await expect(goblin).toHaveCount(1)
  await page.getByTestId('demo-auto-fog').click()
  await expect(page.locator('.tabletop-fog-opaque')).toHaveCount(1)
  await expect(goblin).toHaveCount(0)
  await page.getByTestId('demo-auto-fog').click()
  await expect(goblin).toHaveCount(1)
  expect(supabaseRequests).toEqual([])
})
