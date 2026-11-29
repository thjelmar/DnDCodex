import { test, expect } from './fixtures'
import type { Page } from '@playwright/test'
import { deflateSync } from 'node:zlib'

// Image crop on upload (T-113 item 2): picking a portrait opens a pan-and-zoom dialog, and the
// saved image is the visible part. Local only (IndexedDB, no account) at desktop and phone size.
// The demo blocks image writes, so these tests use a real local campaign.


/** A 400x200 PNG: left half red, right half blue. */
function twoTonepng(): Buffer {
  const w = 400
  const h = 200
  const raw = Buffer.alloc((w * 3 + 1) * h)
  for (let y = 0; y < h; y++) {
    const row = y * (w * 3 + 1)
    for (let x = 0; x < w; x++) {
      const o = row + 1 + x * 3
      if (x < w / 2) raw[o] = 255
      else raw[o + 2] = 255
    }
  }
  const crcTable = Array.from({ length: 256 }, (_, n) => {
    let c = n
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    return c >>> 0
  })
  const crc = (b: Buffer) => {
    let c = 0xffffffff
    for (const x of b) c = crcTable[(c ^ x) & 0xff] ^ (c >>> 8)
    return (c ^ 0xffffffff) >>> 0
  }
  const chunk = (type: string, data: Buffer) => {
    const len = Buffer.alloc(4)
    len.writeUInt32BE(data.length)
    const td = Buffer.concat([Buffer.from(type), data])
    const c = Buffer.alloc(4)
    c.writeUInt32BE(crc(td))
    return Buffer.concat([len, td, c])
  }
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(w, 0)
  ihdr.writeUInt32BE(h, 4)
  ihdr[8] = 8
  ihdr[9] = 2
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ])
}

/** Colour of the left and right edge pixels of the saved portrait. */
async function edgeColors(page: Page) {
  return page.locator('img.entity-image-img').evaluate(async (el) => {
    const img = el as HTMLImageElement
    await img.decode()
    const c = document.createElement('canvas')
    c.width = img.naturalWidth
    c.height = img.naturalHeight
    const ctx = c.getContext('2d')!
    ctx.drawImage(img, 0, 0)
    const px = (x: number) => Array.from(ctx.getImageData(x, Math.floor(c.height / 2), 1, 1).data)
    return { left: px(2), right: px(c.width - 3), w: c.width, h: c.height }
  })
}

async function openDialog(page: Page) {
  await page.goto('/#/')
  await page.getByRole('button', { name: 'Start a campaign' }).click()
  await page.getByPlaceholder('Curse of the Shattered Crown').fill(`Crop ${Date.now()}`)
  await page.getByRole('button', { name: 'Create', exact: true }).click()
  await expect(page).toHaveURL(/#\/campaign\/[^/]+/)
  const cid = new URL(page.url()).hash.split('/')[2]
  await page.goto(`/#/campaign/${cid}/npcs`)
  await page.getByRole('button', { name: 'New NPC' }).first().click()
  await page.locator('.entity-image-empty').first().waitFor()
  await page.locator('.entity-image input[type=file]').first().setInputFiles({
    name: 'two-tone.png',
    mimeType: 'image/png',
    buffer: twoTonepng(),
  })
  await expect(page.getByTestId('crop-frame')).toBeVisible()
  await expect(page.locator('.crop-img')).toBeVisible()
}

for (const [name, viewport] of [
  ['desktop', { width: 1280, height: 800 }],
  ['phone', { width: 390, height: 664 }],
] as const) {
  test.describe(name, () => {
    test.use({ viewport, hasTouch: name === 'phone' })

    test('Save stores the centred crop by default', async ({ page }) => {
      await openDialog(page)
      await page.getByRole('dialog').getByRole('button', { name: 'Save', exact: true }).click()
      await expect(page.locator('img.entity-image-img')).toBeVisible()
      const e = await edgeColors(page)
      expect(e.left[0]).toBeGreaterThan(200) // red on the left
      expect(e.right[2]).toBeGreaterThan(200) // blue on the right
      expect(Math.abs(e.w / e.h - 132 / 156)).toBeLessThan(0.02) // matches the frame
    })

    test('dragging moves the crop, and the Save button is reachable', async ({ page }) => {
      await openDialog(page)
      const box = (await page.getByTestId('crop-frame').boundingBox())!
      const cx = box.x + box.width / 2
      const cy = box.y + box.height / 2
      await page.mouse.move(cx, cy)
      await page.mouse.down()
      await page.mouse.move(cx + 120, cy, { steps: 6 })
      await page.mouse.up()
      await page.getByRole('dialog').getByRole('button', { name: 'Save', exact: true }).click()
      const e = await edgeColors(page)
      expect(e.left[0]).toBeGreaterThan(200)
      expect(e.right[0]).toBeGreaterThan(200) // both edges red: showed the left side
      expect(e.right[2]).toBeLessThan(60)
    })

    test('the zoom slider narrows the visible area', async ({ page }) => {
      await openDialog(page)
      const before = await page.locator('.crop-img').boundingBox()
      await page.getByLabel('Zoom').fill('2')
      const after = await page.locator('.crop-img').boundingBox()
      expect(after!.width).toBeGreaterThan(before!.width * 1.9)
      await page.getByRole('dialog').getByRole('button', { name: 'Save', exact: true }).click()
      await expect(page.locator('img.entity-image-img')).toBeVisible()
    })

    test('the token preview follows the crop', async ({ page }) => {
      await openDialog(page)
      const preview = page.getByTestId('crop-token-preview')
      await expect(preview).toBeVisible()
      const box = (await preview.boundingBox())!
      expect(box.width).toBeLessThan(80)
      const imgX = () => preview.locator('image').getAttribute('x')
      const before = await imgX()
      const f = (await page.getByTestId('crop-frame').boundingBox())!
      await page.mouse.move(f.x + f.width / 2, f.y + f.height / 2)
      await page.mouse.down()
      await page.mouse.move(f.x + f.width / 2 + 60, f.y + f.height / 2, { steps: 5 })
      await page.mouse.up()
      expect(await imgX()).not.toBe(before)
      // Fully visible inside the modal on this viewport.
      const vp = page.viewportSize()!
      expect(box.x + box.width).toBeLessThanOrEqual(vp.width)
    })

    test('the part outside the frame shows dimmed and follows the crop', async ({ page }) => {
      await openDialog(page)
      const ghost = page.getByTestId('crop-ghost')
      await expect(ghost).toBeVisible()
      expect(Number(await ghost.evaluate((el) => getComputedStyle(el).opacity))).toBeCloseTo(0.2, 2)
      const frame = (await page.getByTestId('crop-frame').boundingBox())!
      const g = (await ghost.boundingBox())!
      // The 2:1 image overhangs the portrait frame on both sides.
      expect(g.x).toBeLessThan(frame.x - 5)
      expect(g.x + g.width).toBeGreaterThan(frame.x + frame.width + 5)
      // Dragging on the dimmed area moves both layers together.
      const sx = (await page.getByTestId('crop-stage').boundingBox())!
      await page.mouse.move(sx.x + 4, sx.y + sx.height / 2)
      await page.mouse.down()
      await page.mouse.move(sx.x + 44, sx.y + sx.height / 2, { steps: 4 })
      await page.mouse.up()
      const g2 = (await ghost.boundingBox())!
      expect(g2.x).toBeGreaterThan(g.x + 5)
      // The saved image is still only the visible part.
      await page.getByRole('dialog').getByRole('button', { name: 'Save', exact: true }).click()
      const e = await edgeColors(page)
      expect(Math.abs(e.w / e.h - 132 / 156)).toBeLessThan(0.02)
    })

    test('Cancel stores nothing', async ({ page }) => {
      await openDialog(page)
      await page.getByRole('button', { name: 'Cancel' }).click()
      await expect(page.getByTestId('crop-frame')).toHaveCount(0)
      await expect(page.locator('img.entity-image-img')).toHaveCount(0)
    })
  })
}

// Location covers (T-140): the Location sheet crops a wide 3:1 banner instead of the portrait frame.
for (const [name, viewport] of [
  ['desktop', { width: 1280, height: 800 }],
  ['phone', { width: 390, height: 664 }],
] as const) {
  test.describe(`${name} location cover`, () => {
    test.use({ viewport, hasTouch: name === 'phone' })

    async function openLocation(page: Page) {
      await page.goto('/#/')
      await page.getByRole('button', { name: 'Start a campaign' }).click()
      await page.getByPlaceholder('Curse of the Shattered Crown').fill(`Cover ${Date.now()}`)
      await page.getByRole('button', { name: 'Create', exact: true }).click()
      await expect(page).toHaveURL(/#\/campaign\/[^/]+/)
      const cid = new URL(page.url()).hash.split('/')[2]
      await page.goto(`/#/campaign/${cid}/locations`)
      await page.getByRole('button', { name: /New Location/ }).first().click()
      await page.locator('.entity-image-empty').first().waitFor()
      return cid
    }

    test('a new cover opens a wide frame and saves a 3:1 banner', async ({ page }) => {
      await openLocation(page)
      await page.locator('.entity-image input[type=file]').first().setInputFiles({
        name: 'two-tone.png', mimeType: 'image/png', buffer: twoTonepng(),
      })
      const frame = page.getByTestId('crop-frame')
      await expect(frame).toBeVisible()
      const fb = (await frame.boundingBox())!
      expect(Math.abs(fb.width / fb.height - 3)).toBeLessThan(0.1)
      const vp = page.viewportSize()!
      const stage = (await page.getByTestId('crop-stage').boundingBox())!
      expect(stage.x).toBeGreaterThanOrEqual(0)
      expect(stage.x + stage.width).toBeLessThanOrEqual(vp.width)
      await expect(page.getByTestId('crop-token-preview')).toHaveCount(0)
      await page.getByRole('dialog').getByRole('button', { name: 'Save', exact: true }).click()
      const img = page.locator('img.entity-image-img')
      await expect(img).toBeVisible()
      const e = await edgeColors(page)
      expect(Math.abs(e.w / e.h - 3)).toBeLessThan(0.05)
      const box = (await img.boundingBox())!
      expect(Math.abs(box.width / box.height - 3)).toBeLessThan(0.1)
      expect(box.x + box.width).toBeLessThanOrEqual(vp.width)
    })

    test('an older portrait-cropped image fills the banner and can be re-cropped', async ({ page }) => {
      const cid = await openLocation(page)
      // Seed a location image stored the old way (a 60x90 portrait), then reload.
      const locId = await page.evaluate(async () => {
        const c = document.createElement('canvas')
        c.width = 60
        c.height = 90
        const ctx = c.getContext('2d')!
        ctx.fillStyle = '#c33'
        ctx.fillRect(0, 0, 60, 90)
        const dataUrl = c.toDataURL('image/png')
        const open = () => new Promise<IDBDatabase>((res, rej) => {
          const r = indexedDB.open('dnd-codex')
          r.onsuccess = () => res(r.result)
          r.onerror = () => rej(r.error)
        })
        const db = await open()
        const now = new Date().toISOString()
        const tx = db.transaction(['images', 'locations'], 'readwrite')
        const locs = tx.objectStore('locations')
        const all: any[] = await new Promise((res) => { const q = locs.getAll(); q.onsuccess = () => res(q.result) })
        tx.objectStore('images').put({ id: 'legacy-img', campaignId: all[0].campaignId, name: 'old.png', mime: 'image/png', dataUrl, width: 60, height: 90, bytes: 300, createdAt: now, updatedAt: now })
        locs.put({ ...all[0], imageId: 'legacy-img' })
        await new Promise((res) => { tx.oncomplete = res })
        db.close()
        return all[0].id as string
      })
      await page.goto(`/#/campaign/${cid}/locations?sel=${locId}`)
      await page.reload()
      const img = page.locator('img.entity-image-img')
      await expect(img).toBeVisible()
      const box = (await img.boundingBox())!
      expect(Math.abs(box.width / box.height - 3)).toBeLessThan(0.1) // shown in the wide frame, not stretched
      const fit = await img.evaluate((el) => getComputedStyle(el).objectFit)
      expect(fit).toBe('cover')
      await page.getByRole('button', { name: 'Adjust' }).click()
      await expect(page.getByTestId('crop-frame')).toBeVisible()
      await page.getByRole('dialog').getByRole('button', { name: 'Save', exact: true }).click()
      await expect(page.getByTestId('crop-frame')).toHaveCount(0)
      await expect.poll(async () => {
        const e = await edgeColors(page)
        return Math.abs(e.w / e.h - 3)
      }).toBeLessThan(0.1)
    })
  })
}
