import { deflateSync, crc32 } from 'node:zlib'
import { test, expect } from './fixtures'
import type { Page } from '@playwright/test'

// T-249: dynamic lighting, the Light tool and senses on the DM's board.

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

async function openMapPanel(page: Page) {
  await page.getByRole('tab', { name: 'Map', exact: true }).click()
}

test('a dark map is seen only by light and darkvision, and the preview shows it', async ({ page }) => {
  test.setTimeout(90_000)
  await setup(page)
  await openMapPanel(page)
  await page.getByTestId('lighting-on').check()
  await expect(page.getByTestId('lighting-layer')).toHaveAttribute('data-view', 'dm')
  await page.getByTestId('tool-fog').click()
  await page.getByTestId('fog-auto').check()
  // No light yet: the hero sees only their own square.
  await expect.poll(async () => revealed(page)).toEqual(['2,3'])

  // A torch carried by the hero lights the near room, and nothing past the closed door.
  await page.getByRole('tab', { name: 'Tokens', exact: true }).click()
  await page.getByRole('button', { name: 'Vara', exact: true }).click()
  await page.getByTestId('token-light').selectOption('torch')
  await expect.poll(async () => (await revealed(page)).length).toBe(40)
  await beyond(page).toBe(0)

  // Without the torch, darkvision 10 ft reaches two squares.
  await page.getByTestId('token-light').selectOption('')
  await page.getByTestId('token-darkvisionFt').fill('10')
  if (!(await page.getByTestId('fog-reset').isVisible())) await page.getByTestId('tool-fog').click()
  await page.getByTestId('fog-reset').click()
  await expect.poll(async () => (await revealed(page)).length).toBeLessThan(30)
  expect((await revealed(page)).length).toBeGreaterThan(5)
  expect(await revealed(page)).not.toContain('0,7')

  await preview(page, true)
  await expect(page.getByTestId('lighting-layer')).toHaveAttribute('data-view', 'player')
  await expect(token(page, 'Goblin')).toHaveCount(0)
})

test('the Light tool places a light that is kept with the map', async ({ page }) => {
  test.setTimeout(90_000)
  await setup(page)
  await openMapPanel(page)
  await page.getByTestId('lighting-on').check()
  await page.getByRole('button', { name: 'More actions' }).click()
  await page.getByTestId('light-tool-menu').click()
  await page.getByRole('button', { name: 'Lantern', exact: true }).click()
  const board = (await page.locator('.tabletop-view').boundingBox())!
  await page.mouse.click(board.x + board.width / 2, board.y + board.height / 2)
  await expect(page.getByTestId('light-selected')).toBeVisible()
  await expect.poll(async () => (await scene(page)).lights?.map((l: { brightFt: number; on: boolean }) => [l.brightFt, l.on])).toEqual([[30, true]])
  await expect(page.getByTestId('lighting-layer')).toHaveAttribute('data-lights', '1')
  await page.getByRole('button', { name: 'Delete light' }).click()
  await expect.poll(async () => (await scene(page)).lights).toEqual([])
})

test('the demo player sees the lodge in darkness, with torches and darkvision', async ({ page, supabaseRequests }) => {
  await page.goto('/#/')
  await page.getByRole('button', { name: 'Try the live demo' }).click()
  await page.getByTestId('demo-player-entry').click()
  await page.getByTestId('demo-controls-toggle').click()
  await page.getByTestId('demo-map-doors').click()
  await expect(page.getByTestId('lighting-layer')).toHaveAttribute('data-view', 'player')
  await expect(page.getByTestId('flame').first()).toBeAttached()
  await page.getByTestId('demo-lighting').click()
  await expect(page.getByTestId('lighting-layer')).toHaveCount(0)
  expect(supabaseRequests).toEqual([])
})

// T-258: a light nobody has a line to must leave no trace, its color included.
test('players get no hint of a light behind a wall, with or without fog', async ({ page }) => {
  await page.goto('/#/')
  const result = await page.evaluate(async () => {
    const { drawLighting } = await import(/* @vite-ignore */ '/src/lib/lightCanvas.ts')
    // 12 x 4 cells with a full-height wall at x = 6: the viewer is left of it, a torch right of it.
    const draw = (fogOn: boolean, lights: number[]) => {
      const canvas = drawLighting({
        width: 480, height: 160, maxSide: 480, fogOn,
        grid: { cellPx: 40, offsetX: 0, offsetY: 0, lighting: true, light: 'dark' },
        segments: [[6, 0, 6, 4]], bounds: { minX: 0, minY: 0, maxX: 12, maxY: 4 },
        viewers: [{ center: [1.5, 2], reach: 0 }],
        glows: lights.map((col) => ({ col, row: 2, brightFt: 10, dimFt: 40, color: '#ffb35c' })),
      })
      return canvas.getContext('2d')!
    }
    return [false, true].map((fogOn) => {
      const dark = draw(fogOn, [])
      // A torch behind the wall, and one in front whose radius reaches past it.
      const lit = draw(fogOn, [4.5, 9])
      const behind = (c: CanvasRenderingContext2D) => Array.from(c.getImageData(244, 0, 236, 160).data).join()
      return { same: behind(lit) === behind(dark), seenAlpha: lit.getImageData(180, 80, 1, 1).data[3] }
    })
  })
  for (const r of result) {
    expect(r.same).toBe(true)
    expect(r.seenAlpha).toBeLessThan(40)
  }
})

// T-262: with fog off, what nobody sees is black. The map picture can have glows painted into it,
// and a see-through shade would give them away.
test('without fog, a player sees nothing of a closed room, and the same as before of their own', async ({ page }) => {
  await page.goto('/#/')
  const result = await page.evaluate(async () => {
    const { drawLighting } = await import(/* @vite-ignore */ '/src/lib/lightCanvas.ts')
    const alpha = (darkness: number, fogOn: boolean) => {
      const ctx = drawLighting({
        width: 480, height: 160, maxSide: 480, fogOn,
        grid: { cellPx: 40, offsetX: 0, offsetY: 0, lighting: true, darkness },
        segments: [[6, 0, 6, 4]], bounds: { minX: 0, minY: 0, maxX: 12, maxY: 4 },
        viewers: [{ center: [1.5, 2], reach: 0 }],
        glows: [{ col: 9, row: 2, brightFt: 10, dimFt: 20, color: '#ffb35c' }],
      }).getContext('2d')!
      return { hidden: ctx.getImageData(360, 80, 1, 1).data[3], seen: ctx.getImageData(220, 20, 1, 1).data[3] }
    }
    return { dim: alpha(0.65, false), low: alpha(0.25, false), day: alpha(0, false), memory: alpha(0.65, true) }
  })
  expect(result.dim.hidden).toBe(255)
  expect(result.low.hidden).toBe(255)
  expect(Math.abs(result.dim.seen - 0.65 * 255)).toBeLessThan(4)
  expect(Math.abs(result.low.seen - 0.25 * 255)).toBeLessThan(4)
  expect(result.day.hidden).toBe(0) // full daylight hides nothing
  expect(Math.abs(result.memory.hidden - 0.72 * 255)).toBeLessThan(4) // explored ground stays a gray memory
})
