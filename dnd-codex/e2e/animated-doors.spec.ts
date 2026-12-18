import { deflateSync, crc32 } from 'node:zlib'
import { test, expect } from './fixtures'
import type { Page } from '@playwright/test'

// T-251: an animated door from the AnimatedDoors mod imports with its picture, shows the picture
// for the DM, and swings when the DM clicks it. The file is generated here: a small map picture
// and one door picture (a tiny PNG).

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

function dd2vtt() {
  const hash = 'sha256:testdoor'
  return {
    format: 0.3,
    resolution: { map_origin: { x: 0, y: 0 }, map_size: { x: 11, y: 8 }, pixels_per_grid: 40 },
    line_of_sight: [[{ x: 1, y: 1 }, { x: 2, y: 1 }], [{ x: 4, y: 1 }, { x: 6, y: 1 }, { x: 6, y: 5 }]],
    portals: [{ position: { x: 3, y: 1 }, bounds: [{ x: 2, y: 1 }, { x: 4, y: 1 }], rotation: 0, closed: true, freestanding: false, animated: true, animated_door_id: '1' }],
    lights: [],
    environment: { baked_lighting: true, ambient_light: 'ffffffff' },
    image: png(440, 320),
    level_name: 'Ground', bottom: 0, top: 0,
    animated_doors: {
      schema_version: 10,
      exporter: { id: 'AnimatedDoors', version: '1.0.6' },
      assets: { [hash]: { mime_type: 'image/png', width: 32, height: 12, image: png(32, 12) } },
      instances: {
        1: {
          source: 'portal', animated: true, bounds: [{ x: 2, y: 1 }, { x: 4, y: 1 }], asset: hash, hinge_bound_index: 0,
          animation: { type: 'swing', double: false, direction: 1 }, swing_degrees: 90,
          transform: { origin: { x: 2, y: 0.8 }, axis_x: { x: 2, y: 0 }, axis_y: { x: 0, y: 0.4 } },
          targets: { foundry: { animation: { duration: 400 } } },
        },
      },
    },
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


async function importAndShowWalls(page: Page) {
  const cid = await newCampaign(page)
  await page.goto(`/#/campaign/${cid}/battlemap`)
  await page.getByTestId('dd2vtt-open').click()
  await pick(page, 'Animated.dd2vtt', dd2vtt())
  await expect(page.getByTestId('dd2vtt-summary')).toContainText('1 door (1 animated)')
  await page.getByTestId('dd2vtt-go').click()
  await page.getByRole('button', { name: 'More actions' }).click()
  await page.getByTestId('walls-toggle').click()
  await expect(page.getByTestId('walls-overlay')).toBeVisible()
}

test('the door picture is stored, drawn closed, and swings open and shut on click', async ({ page }) => {
  await importAndShowWalls(page)

  await expect.poll(() => page.evaluate(async () => {
    const { db } = await import(/* @vite-ignore */ '/src/db/db.ts')
    const d = (await db.scenes.toArray())[0]?.wallDoors?.[0]
    return d && { img: d.anim?.img.slice(0, 22), hinge: d.anim?.hinge, swing: d.anim?.swing, ms: d.anim?.ms, origin: d.anim?.origin }
  })).toEqual({ img: 'data:image/png;base64,', hinge: 'a', swing: 90, ms: 400, origin: [2, 0.8] })

  const door = page.getByTestId('overlay-door')
  const pic = page.getByTestId('door-picture')
  await expect(pic).toHaveCount(1)
  await expect(pic).toHaveAttribute('data-progress', '0.00')
  await expect(page.locator('[data-testid="door-picture"] image')).toHaveCount(1)

  // Open: it swings, a second click while it swings changes nothing, then the state is saved.
  await door.dispatchEvent('click')
  await expect(door).toHaveAttribute('data-swinging', 'true')
  await door.dispatchEvent('click')
  await expect(door).toHaveAttribute('data-open', 'true')
  await expect(door).toHaveAttribute('data-swinging', 'false')
  await expect(pic).toHaveAttribute('data-progress', '1.00')
  await expect.poll(() => page.evaluate(async () => {
    const { db } = await import(/* @vite-ignore */ '/src/db/db.ts')
    return (await db.scenes.toArray())[0].wallDoors?.[0]?.open
  })).toBe(true)

  // Close again.
  await door.dispatchEvent('click')
  await expect(door).toHaveAttribute('data-open', 'false')
  await expect(pic).toHaveAttribute('data-progress', '0.00')
})

test('with reduced motion the door jumps to its new state', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await importAndShowWalls(page)
  const door = page.getByTestId('overlay-door')
  await door.dispatchEvent('click')
  await expect(door).toHaveAttribute('data-open', 'true')
  await expect(door).toHaveAttribute('data-swinging', 'false')
  await expect(page.getByTestId('door-picture')).toHaveAttribute('data-progress', '1.00')
})

// T-253: door art is map art. It shows with the wall markers off, and a click still swings the door.
test('with the markers off the door picture still shows and a click opens the door', async ({ page }) => {
  const cid = await newCampaign(page)
  await page.goto(`/#/campaign/${cid}/battlemap`)
  await page.getByTestId('dd2vtt-open').click()
  await pick(page, 'Animated.dd2vtt', dd2vtt())
  await expect(page.getByTestId('dd2vtt-summary')).toContainText('1 door (1 animated)')
  await page.getByTestId('dd2vtt-go').click()
  await expect(page.getByTestId('door-picture')).toHaveCount(1)
  await expect(page.getByTestId('walls-overlay')).toHaveCount(0)
  await expect(page.getByTestId('overlay-wall')).toHaveCount(0)

  const door = page.getByTestId('door-art')
  await expect(door).toHaveAttribute('data-open', 'false')
  await door.dispatchEvent('click')
  await expect(door).toHaveAttribute('data-open', 'true')
  await expect(page.getByTestId('door-picture')).toHaveAttribute('data-progress', '1.00')
  await expect(page.getByTestId('walls-overlay')).toHaveCount(0)

  // The click target is at least 44px wide on screen.
  const hit = page.locator('[data-testid="door-art"] line').first()
  expect(Number(await hit.getAttribute('stroke-width'))).toBeGreaterThanOrEqual(44)

  // Turning the markers on adds the markers and keeps one picture.
  await page.getByRole('button', { name: 'More actions' }).click()
  await page.getByTestId('walls-toggle').click()
  await expect(page.getByTestId('walls-overlay')).toBeVisible()
  await expect(page.getByTestId('door-picture')).toHaveCount(1)
  await expect(page.getByTestId('overlay-door')).toHaveAttribute('data-open', 'true')
})

// T-254: in the wall editor a picked animated door has an Open door / Close door button that swings it.
test('in the wall editor the Open door button swings the picked door open and shut', async ({ page }) => {
  const cid = await newCampaign(page)
  await page.goto(`/#/campaign/${cid}/battlemap`)
  await page.getByTestId('dd2vtt-open').click()
  await pick(page, 'Animated.dd2vtt', dd2vtt())
  await page.getByTestId('dd2vtt-go').click()
  await expect(page.getByTestId('door-picture')).toHaveCount(1)
  await page.getByRole('button', { name: 'More actions' }).click()
  await page.getByTestId('walls-edit-menu').click()
  await expect(page.getByTestId('wall-edit-layer')).toBeVisible()

  // The picture is on the board while editing, and no button shows until a door is picked.
  const pic = page.getByTestId('door-picture')
  await expect(pic).toHaveCount(1)
  await expect(page.getByTestId('we-door-toggle')).toHaveCount(0)

  const doorId = await page.evaluate(async () => {
    const { db } = await import(/* @vite-ignore */ '/src/db/db.ts')
    return (await db.scenes.toArray())[0].wallDoors![0].id
  })
  await page.locator(`[data-testid="wall-hit"][data-piece-id="${doorId}"]`).dispatchEvent('pointerdown', { bubbles: true })
  const toggle = page.getByTestId('we-door-toggle')
  await expect(toggle).toHaveText('Open door')

  await toggle.click()
  await expect(pic).toHaveAttribute('data-progress', '1.00')
  await expect(toggle).toHaveText('Close door')
  // T-255: an open door is easy to see: a dashed swing arc, gone again when it shuts.
  await expect(page.getByTestId('door-swing-arc')).toHaveCount(1)
  await expect.poll(() => page.evaluate(async () => {
    const { db } = await import(/* @vite-ignore */ '/src/db/db.ts')
    return (await db.scenes.toArray())[0].wallDoors?.[0]?.open
  })).toBe(true)

  await toggle.click()
  await expect(pic).toHaveAttribute('data-progress', '0.00')
  await expect(toggle).toHaveText('Open door')
  await expect(page.getByTestId('door-swing-arc')).toHaveCount(0)
})

// T-255: the wall editor panel can cover the doors, so it can move to the bottom of the board.
test('the wall editor panel moves to the bottom so it does not cover the doors', async ({ page }) => {
  const cid = await newCampaign(page)
  await page.goto(`/#/campaign/${cid}/battlemap`)
  await page.getByTestId('dd2vtt-open').click()
  await pick(page, 'Animated.dd2vtt', dd2vtt())
  await page.getByTestId('dd2vtt-go').click()
  await expect(page.getByTestId('door-picture')).toHaveCount(1)
  await page.getByRole('button', { name: 'More actions' }).click()
  await page.getByTestId('walls-edit-menu').click()
  const panel = page.locator('.bm-flyout')
  await expect(panel).not.toHaveClass(/bm-flyout-down/)
  await page.getByTestId('we-dock').click()
  await expect(panel).toHaveClass(/bm-flyout-down/)
  const box = await panel.boundingBox()
  const art = await page.getByTestId('door-art').first().boundingBox()
  expect(box!.y).toBeGreaterThan(art!.y)
  await page.getByTestId('we-dock').click()
  await expect(panel).not.toHaveClass(/bm-flyout-down/)
})

// T-256: the DM locks and unlocks a door from the board, with the markers off. Click still opens it.
test('the DM locks and unlocks a door on the board without the wall editor', async ({ page }) => {
  const cid = await newCampaign(page)
  await page.goto(`/#/campaign/${cid}/battlemap`)
  await page.getByTestId('dd2vtt-open').click()
  await pick(page, 'Animated.dd2vtt', dd2vtt())
  await page.getByTestId('dd2vtt-go').click()
  const door = page.getByTestId('door-art')
  await expect(door).toHaveAttribute('data-locked', 'false')
  await expect(page.getByTestId('walls-overlay')).toHaveCount(0)
  const saved = () => page.evaluate(async () => {
    const { db } = await import(/* @vite-ignore */ '/src/db/db.ts')
    return (await db.scenes.toArray())[0].wallDoors?.[0]?.locked ?? false
  })

  // Shift-click locks. A locked door shows a badge and a plain click does not open it.
  await door.dispatchEvent('click', { shiftKey: true })
  await expect(door).toHaveAttribute('data-locked', 'true')
  await expect(page.getByTestId('door-lock-badge')).toHaveCount(1)
  await expect.poll(saved).toBe(true)
  await door.dispatchEvent('click')
  await expect(door).toHaveAttribute('data-open', 'false')

  // The badge unlocks, and a plain click opens the door again.
  await page.getByTestId('door-lock-badge').click()
  await expect(door).toHaveAttribute('data-locked', 'false')
  await expect(page.getByTestId('door-lock-badge')).toHaveCount(0)
  await expect.poll(saved).toBe(false)
  await door.dispatchEvent('click')
  await expect(door).toHaveAttribute('data-open', 'true')
  await door.dispatchEvent('click')
  await expect(door).toHaveAttribute('data-open', 'false')

  // Right-click locks; a long press (touch or mouse) unlocks and does not also open the door.
  await door.dispatchEvent('contextmenu')
  await expect(door).toHaveAttribute('data-locked', 'true')
  await page.waitForTimeout(900)
  const hit = page.locator('[data-testid="door-art"] line').first()
  const box = (await hit.boundingBox())!
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
  await page.mouse.down()
  await page.waitForTimeout(800)
  await page.mouse.up()
  await expect(door).toHaveAttribute('data-locked', 'false')
  await expect(door).toHaveAttribute('data-open', 'false')
  await expect.poll(saved).toBe(false)
})
