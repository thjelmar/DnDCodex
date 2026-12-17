import { deflateSync, crc32 } from 'node:zlib'
import { test, expect } from './fixtures'
import type { Page } from '@playwright/test'

// T-247: draw, fix and type walls and doors by hand, undo and redo, and replace walls from a new import.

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


const scene = (page: Page) => page.evaluate(async () => {
  const { db } = await import(/* @vite-ignore */ '/src/db/db.ts')
  const s = (await db.scenes.toArray())[0]
  return JSON.parse(JSON.stringify(s))
})
const sceneWalls = (page: Page) => expect.poll(async () => {
  const s = await scene(page)
  return { walls: s.walls?.length ?? 0, doors: s.wallDoors?.length ?? 0 }
})

/** Where a grid point sits on screen, from the board's own rectangle (440 by 320 px, 40 px cells). */
async function cellAt(page: Page, col: number, row: number) {
  const box = (await page.locator('.tabletop-board').boundingBox())!
  return { x: box.x + (col * 40 / 440) * box.width, y: box.y + (row * 40 / 320) * box.height }
}
async function tap(page: Page, col: number, row: number) {
  const p = await cellAt(page, col, row)
  await page.mouse.click(p.x, p.y)
}
async function openEditor(page: Page) {
  await page.getByRole('button', { name: 'More actions' }).click()
  await page.getByTestId('walls-edit-menu').click()
  await expect(page.getByTestId('wall-edit-bar')).toBeVisible()
}
async function importMap(page: Page, cid: string, body: unknown) {
  await page.goto(`/#/campaign/${cid}/battlemap`)
  await page.getByTestId('dd2vtt-open').click()
  await pick(page, 'Camp.dd2vtt', body)
  await page.getByTestId('dd2vtt-go').click()
  await expect(page.getByTestId('bm-studio')).toBeVisible()
}

test('draws a wall on an image-only map, sets a door and its type, and undoes and redoes', async ({ page, supabaseRequests }) => {
  const cid = await newCampaign(page)
  await importMap(page, cid, { format: 0.3, resolution: dd2vtt().resolution, image: png(440, 320) })
  await openEditor(page)

  // Draw a wall run of two pieces; tapping the last point again ends it.
  await page.getByTestId('we-tool-wall').click()
  await tap(page, 2, 2)
  await tap(page, 6, 2)
  await tap(page, 6, 5)
  await expect(page.getByTestId('wall-draft')).toHaveCount(1)
  await tap(page, 6, 5)
  await expect(page.getByTestId('wall-draft')).toHaveCount(0)
  await expect(page.getByTestId('overlay-wall')).toHaveCount(2)
  await sceneWalls(page).toEqual({ walls: 2, doors: 0 })
  const s0 = await scene(page)
  expect(s0.walls[0].a).toEqual([2, 2])
  expect(s0.walls[1].b).toEqual([6, 5])

  // Draw a door along the first wall.
  await page.getByTestId('we-tool-door').click()
  await tap(page, 3, 2)
  await tap(page, 4, 2)
  await expect(page.getByTestId('overlay-door')).toHaveCount(1)
  await expect(page.getByTestId('we-type-panel')).toBeVisible()
  await sceneWalls(page).toEqual({ walls: 2, doors: 1 })

  // Make it a secret door and lock it.
  await page.getByTestId('we-type-secret').click()
  await expect(page.getByTestId('overlay-door')).toHaveAttribute('data-type', 'secret')
  await page.getByTestId('we-locked').check()
  await expect(page.getByTestId('overlay-door')).toHaveAttribute('data-locked', 'true')
  await expect.poll(async () => (await scene(page)).wallDoors[0]).toMatchObject({ secret: true, locked: true, open: false })

  // A wall piece can become a window.
  await page.getByTestId('we-tool-select').click()
  await page.locator('[data-testid="wall-hit"]').nth(1).dispatchEvent('pointerdown', { bubbles: true })
  await page.getByTestId('we-type-window').click()
  await expect(page.locator('[data-testid="overlay-wall"][data-type="window"]')).toHaveCount(1)
  await expect.poll(async () => (await scene(page)).walls.map((w: { kind?: string }) => w.kind ?? 'wall').sort()).toEqual(['wall', 'window'])

  // Undo walks back through the edits, redo walks forward.
  await page.getByTestId('we-undo').click() // window
  await expect(page.locator('[data-testid="overlay-wall"][data-type="window"]')).toHaveCount(0)
  await page.getByTestId('we-undo').click() // locked
  await page.getByTestId('we-undo').click() // secret
  await page.getByTestId('we-undo').click() // the door
  await expect(page.getByTestId('overlay-door')).toHaveCount(0)
  await sceneWalls(page).toEqual({ walls: 2, doors: 0 })
  await page.getByTestId('we-redo').click()
  await expect(page.getByTestId('overlay-door')).toHaveCount(1)
  await sceneWalls(page).toEqual({ walls: 2, doors: 1 })
  // Keyboard: Ctrl+Z and Ctrl+Shift+Z do the same.
  await page.keyboard.press('Control+z')
  await expect(page.getByTestId('overlay-door')).toHaveCount(0)
  await page.keyboard.press('Control+Shift+z')
  await expect(page.getByTestId('overlay-door')).toHaveCount(1)

  // Pick the door and delete it with the button.
  await page.locator('[data-testid="wall-hit"]').nth(2).dispatchEvent('pointerdown', { bubbles: true })
  await page.getByTestId('we-delete').click()
  await expect(page.getByTestId('overlay-door')).toHaveCount(0)
  await sceneWalls(page).toEqual({ walls: 2, doors: 0 })

  // Nothing about the editor reached the cloud.
  expect(supabaseRequests.filter((u) => /shared_scene/.test(u))).toHaveLength(0)
})

test('splits a wall, shows a gap and joins it', async ({ page }) => {
  const cid = await newCampaign(page)
  await importMap(page, cid, { format: 0.3, resolution: dd2vtt().resolution, image: png(440, 320) })
  await openEditor(page)
  await page.getByTestId('we-tool-wall').click()
  await tap(page, 2, 2)
  await tap(page, 6, 2)
  await tap(page, 6, 2)
  // A second wall that ends a hair away (free placement is off, so use two taps a quarter square apart).
  await page.getByTestId('we-free').check()
  await page.getByTestId('we-tool-wall').click()
  const p = await cellAt(page, 6.2, 2)
  const q = await cellAt(page, 6.2, 5)
  await page.mouse.click(p.x, p.y)
  await page.mouse.click(q.x, q.y)
  await page.mouse.click(q.x, q.y)
  await expect(page.getByTestId('overlay-wall')).toHaveCount(2)
  await expect(page.getByTestId('wall-gap')).toHaveCount(1)
  await expect(page.getByTestId('we-gaps')).toContainText('1 gap')
  await page.getByTestId('we-join-gaps').click()
  await expect(page.getByTestId('wall-gap')).toHaveCount(0)

  await page.getByTestId('we-tool-split').click()
  await tap(page, 4, 2)
  await expect(page.getByTestId('overlay-wall')).toHaveCount(3)
  await sceneWalls(page).toEqual({ walls: 3, doors: 0 })
})

test('replaces the walls from a new import and keeps tokens, fog and the picture', async ({ page }) => {
  const cid = await newCampaign(page)
  await importMap(page, cid, dd2vtt())
  await sceneWalls(page).toEqual({ walls: 2, doors: 1 })
  // Give the map some fog, then reload so the editor starts from what is stored.
  await page.evaluate(async () => {
    const { db } = await import(/* @vite-ignore */ '/src/db/db.ts')
    const s = (await db.scenes.toArray())[0]
    await db.scenes.update(s.id, { fog: { enabled: true, revealed: ['1,1', '2,1'] } })
  })
  await page.reload()
  await page.getByText('Camp', { exact: true }).first().click()
  await expect(page.getByTestId('bm-studio')).toBeVisible()
  const before = await scene(page)
  expect(before.fog.revealed).toHaveLength(2)
  await openEditor(page)

  const other = dd2vtt({
    line_of_sight: [[{ x: 2, y: 2 }, { x: 8, y: 2 }]],
    portals: [],
    lights: [],
  })
  await page.getByTestId('we-replace-file').setInputFiles({ name: 'Other.dd2vtt', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(other)) })
  await expect(page.getByTestId('we-replace-confirm')).toContainText('This replaces the walls, doors and lights on this map. Tokens and fog stay.')
  // Nothing changes until it is confirmed.
  expect((await scene(page)).walls.length).toBe(2)
  await page.getByTestId('we-replace-yes').click()
  await sceneWalls(page).toEqual({ walls: 1, doors: 0 })
  const after = await scene(page)
  expect(after.lights ?? []).toEqual([])
  for (const k of ['tokens', 'fog', 'imageId', 'name', 'grid', 'width', 'height']) expect(after[k]).toEqual(before[k])

  // It is one undo step.
  await page.getByTestId('we-undo').click()
  await sceneWalls(page).toEqual({ walls: 2, doors: 1 })
  await expect.poll(async () => (await scene(page)).lights.length).toBe(1)
})

test('drags an end handle and the piece joined there follows', async ({ page }) => {
  const cid = await newCampaign(page)
  await importMap(page, cid, { format: 0.3, resolution: dd2vtt().resolution, image: png(440, 320) })
  await openEditor(page)
  await page.getByTestId('we-tool-wall').click()
  await tap(page, 2, 2)
  await tap(page, 6, 2)
  await tap(page, 6, 5)
  await tap(page, 6, 5)
  await page.getByTestId('we-tool-select').click()
  await page.locator('[data-testid="wall-hit"]').nth(0).dispatchEvent('pointerdown', { bubbles: true })
  await expect(page.getByTestId('wall-handle-b')).toHaveCount(1)
  const from = await cellAt(page, 6, 2)
  const to = await cellAt(page, 8, 2)
  await page.mouse.move(from.x, from.y)
  await page.mouse.down()
  await page.mouse.move((from.x + to.x) / 2, to.y)
  await page.mouse.move(to.x, to.y)
  await page.mouse.up()
  await expect.poll(async () => {
    const s = await scene(page)
    return [s.walls?.[0]?.b, s.walls?.[1]?.a]
  }).toEqual([[8, 2], [8, 2]])
  // One undo puts both back.
  await page.getByTestId('we-undo').click()
  await expect.poll(async () => (await scene(page)).walls?.[1]?.a).toEqual([6, 2])
})

// T-252: right-click ends a wall run, and the keyboard undoes and redoes walls.
async function setup(page: Page) {
  const cid = await newCampaign(page)
  await importMap(page, cid, { format: 0.3, resolution: dd2vtt().resolution, image: png(440, 320) })
  await openEditor(page)
  await page.getByTestId('we-tool-wall').click()
}
async function rightClick(page: Page, col: number, row: number) {
  const p = await cellAt(page, col, row)
  await page.mouse.click(p.x, p.y, { button: 'right' })
}

test('right-click ends the wall run, keeps the browser menu closed, and the next click starts a new run', async ({ page }) => {
  await setup(page)
  // Nothing in progress: a right-click does nothing.
  await rightClick(page, 1, 1)
  await expect(page.getByTestId('wall-draft')).toHaveCount(0)
  await sceneWalls(page).toEqual({ walls: 0, doors: 0 })

  await tap(page, 2, 2)
  await tap(page, 6, 2)
  await expect(page.getByTestId('wall-draft')).toHaveCount(1)
  const prevented = await page.evaluate(() => {
    const el = document.querySelector('.tabletop-view')!
    const ev = new MouseEvent('contextmenu', { bubbles: true, cancelable: true, button: 2 })
    el.dispatchEvent(ev)
    return ev.defaultPrevented
  })
  expect(prevented).toBe(true)
  await sceneWalls(page).toEqual({ walls: 1, doors: 0 })
  await expect(page.getByTestId('wall-draft')).toHaveCount(0)

  // The next left click starts a new run, then a right-click ends it.
  await tap(page, 2, 5)
  await tap(page, 6, 5)
  await expect(page.getByTestId('wall-draft')).toHaveCount(1)
  await rightClick(page, 6, 5)
  await sceneWalls(page).toEqual({ walls: 2, doors: 0 })
})

test('right-click cancels a half-placed door', async ({ page }) => {
  await setup(page)
  await tap(page, 2, 2)
  await tap(page, 6, 2)
  await tap(page, 6, 2)
  await page.getByTestId('we-tool-door').click()
  await tap(page, 3, 2)
  await rightClick(page, 4, 3)
  await tap(page, 5, 2) // a new first end, not the second end of the old door
  await sceneWalls(page).toEqual({ walls: 1, doors: 0 })
})

test('Ctrl+Z, Ctrl+Y and Ctrl+Shift+Z undo and redo walls, also after a toolbar checkbox or button was clicked', async ({ page }) => {
  await setup(page)
  await tap(page, 2, 2)
  await tap(page, 6, 2)
  await tap(page, 6, 2)
  await sceneWalls(page).toEqual({ walls: 1, doors: 0 })

  // Focus on the board.
  await page.keyboard.press('Control+z')
  await sceneWalls(page).toEqual({ walls: 0, doors: 0 })
  await page.keyboard.press('Control+y')
  await sceneWalls(page).toEqual({ walls: 1, doors: 0 })
  await page.keyboard.press('Control+z')
  await page.keyboard.press('Control+Shift+z')
  await sceneWalls(page).toEqual({ walls: 1, doors: 0 })

  // Focus on a checkbox in the toolbar, then on a button.
  await page.getByTestId('we-free').check()
  await page.keyboard.press('Control+z')
  await sceneWalls(page).toEqual({ walls: 0, doors: 0 })
  await page.keyboard.press('Control+Shift+z')
  await sceneWalls(page).toEqual({ walls: 1, doors: 0 })
  await page.getByTestId('we-tool-select').click()
  await page.keyboard.press('Control+z')
  await sceneWalls(page).toEqual({ walls: 0, doors: 0 })
  await page.keyboard.press('Control+y')
  await sceneWalls(page).toEqual({ walls: 1, doors: 0 })
})

test('the keys leave walls alone once Edit walls is off', async ({ page }) => {
  await setup(page)
  await tap(page, 2, 2)
  await tap(page, 6, 2)
  await tap(page, 6, 2)
  await sceneWalls(page).toEqual({ walls: 1, doors: 0 })
  await page.getByTestId('we-done').click()
  await expect(page.getByTestId('wall-edit-bar')).toHaveCount(0)
  await page.keyboard.press('Control+z')
  await sceneWalls(page).toEqual({ walls: 1, doors: 0 })
})
