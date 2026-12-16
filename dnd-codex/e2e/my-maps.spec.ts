import { test, expect } from './fixtures'
import type { Page } from '@playwright/test'

// "My maps" (T-231): the user's own battle maps, in no campaign, and copies of them in campaigns.
// Runs signed out against the unreachable placeholder backend, so everything here is local.

async function pngOfSize(page: Page, width: number, height: number): Promise<Buffer> {
  const dataUrl = await page.evaluate(
    ([w, h]) => {
      const c = document.createElement('canvas')
      c.width = w
      c.height = h
      const g = c.getContext('2d')!
      g.fillStyle = '#7a8f5a'
      g.fillRect(0, 0, w, h)
      return c.toDataURL('image/png')
    },
    [width, height],
  )
  return Buffer.from(dataUrl.split(',')[1], 'base64')
}

async function uploadMyMap(page: Page, name: string): Promise<void> {
  await page.goto('/#/tools/mymaps')
  const png = await pngOfSize(page, 1000, 600)
  await page.getByTestId('mymaps-file').setInputFiles({ name: 'cave.png', mimeType: 'image/png', buffer: png })
  const dialog = page.getByRole('dialog', { name: 'New map' })
  await expect(dialog.getByLabel('Name')).toHaveValue('cave')
  await dialog.getByLabel('Name').fill(name)
  await dialog.getByLabel('Squares across', { exact: true }).fill('20')
  await dialog.getByTestId('mymaps-save').click()
  await expect(page.getByTestId('mymaps-card').filter({ hasText: name })).toContainText('20 × 12 squares')
}

async function newCampaign(page: Page): Promise<string> {
  await page.goto('/#/')
  await page.getByRole('button', { name: 'Start a campaign' }).click()
  await page.getByPlaceholder('Curse of the Shattered Crown').fill(`E2E My maps ${Date.now()}`)
  await page.getByRole('button', { name: 'Create', exact: true }).click()
  await expect(page).toHaveURL(/#\/campaign\/[^/]+/)
  return new URL(page.url()).hash.split('/')[2]
}

interface Row {
  id: string
  [k: string]: unknown
}

async function readTable(page: Page, table: string): Promise<Row[]> {
  return page.evaluate(
    (name) =>
      new Promise<Row[]>((resolve, reject) => {
        const req = indexedDB.open('dnd-codex')
        req.onerror = () => reject(req.error)
        req.onsuccess = () => {
          const all = req.result.transaction(name).objectStore(name).getAll()
          all.onsuccess = () => {
            req.result.close()
            resolve(all.result as Row[])
          }
          all.onerror = () => reject(all.error)
        }
      }),
    table,
  )
}

const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' }

test.describe('my maps', () => {
  test('upload, rename, add to a campaign, then delete without breaking the copy', async ({ page, supabaseRequests }) => {
    const campaignId = await newCampaign(page)
    await uploadMyMap(page, 'Sea Cave')
    expect(supabaseRequests.filter((u) => u.includes('/storage/'))).toEqual([])

    // Rename and re-grid.
    await page.getByTestId('mymaps-card').click()
    const dialog = page.getByRole('dialog', { name: 'Sea Cave' })
    await dialog.getByLabel('Name').fill('Tide Cave')
    await dialog.getByLabel('Grid offset X', { exact: true }).fill('7')
    await dialog.getByTestId('mymaps-save').click()
    await expect(page.getByTestId('mymaps-card')).toContainText('Tide Cave')

    // Add to campaign: opens the copy in the editor.
    await page.getByTestId('mymaps-card').click()
    await page.getByRole('dialog', { name: 'Tide Cave' }).getByTestId('mymaps-campaign').selectOption(campaignId)
    await page.getByTestId('mymaps-add').click()
    await expect(page).toHaveURL(new RegExp(`#/campaign/${campaignId}/battlemap`))
    await expect(page.getByLabel('Battle map name')).toHaveValue('Tide Cave')
    const [scene] = await readTable(page, 'scenes')
    expect(scene).toMatchObject({ campaignId, name: 'Tide Cave', width: 1000, height: 600, grid: { cellPx: 50, offsetX: 7, offsetY: 0 } })
    const [entry] = await readTable(page, 'myMaps')
    expect(entry).not.toHaveProperty('dataUrl')
    expect(scene.imageId).not.toBe(entry.id)

    // Delete the saved map: the campaign keeps its own copy of the image.
    await page.goto('/#/tools/mymaps')
    await page.getByTestId('mymaps-card').click()
    await page.getByTestId('mymaps-delete').click()
    await page.getByRole('dialog', { name: 'Delete this map?' }).getByRole('button', { name: 'Delete', exact: true }).click()
    await expect(page.getByTestId('mymaps-card')).toHaveCount(0)
    expect(await readTable(page, 'myMaps')).toEqual([])
    expect(await readTable(page, 'myMapImages')).toEqual([])
    const image = (await readTable(page, 'images')).find((i) => i.id === scene.imageId)
    expect(String(image?.dataUrl)).toMatch(/^data:image\//)
  })

  test('From My maps on the Battle Map tab, including full screen, adds and selects the copy', async ({ page, supabaseRequests }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    const campaignId = await newCampaign(page)
    await uploadMyMap(page, 'Bandit Camp')

    // With no map open yet.
    await page.goto(`/#/campaign/${campaignId}/battlemap`)
    await page.getByRole('button', { name: 'From My maps' }).click()
    await page.getByTestId('mymaps-pick').click()
    await expect(page.getByLabel('Battle map name')).toHaveValue('Bandit Camp')

    // From the full-screen editor, through More.
    await page.getByTestId('map-fullscreen').click()
    await expect(page.locator('.bm-studio.expanded')).toBeVisible()
    await page.getByRole('button', { name: 'More actions' }).click()
    await page.getByRole('menuitem', { name: 'From My maps' }).click()
    await page.getByTestId('mymaps-pick').click()
    await expect(page.getByTestId('mymaps-picker')).toHaveCount(0)
    await expect.poll(async () => (await readTable(page, 'scenes')).length).toBe(2)
    // Still in full screen, on the new copy, and Exit still leaves it.
    await expect(page.locator('.bm-studio.expanded')).toBeVisible()
    await page.getByTestId('map-fullscreen').first().click()
    await expect(page.locator('.bm-studio.expanded')).toHaveCount(0)
    await expect.poll(() => page.evaluate(() => !!document.fullscreenElement)).toBe(false)
    // Nothing went to players.
    expect(supabaseRequests.filter((u) => u.includes('shared_scene'))).toEqual([])
  })

  for (const [label, size] of [
    ['desktop', { width: 1440, height: 900 }],
    ['tablet', { width: 1024, height: 768 }],
  ] as const) {
    test(`From My maps in Run mode (${label}), docked and full screen`, async ({ page, supabaseRequests }) => {
      await page.setViewportSize(size)
      const campaignId = await newCampaign(page)
      await uploadMyMap(page, 'Bandit Camp')
      const sceneCount = async () => (await readTable(page, 'scenes')).length

      // With no map in the campaign yet.
      await page.goto(`/#/run/${campaignId}`)
      await page.getByRole('button', { name: 'From My maps' }).click()
      await page.getByTestId('mymaps-pick').click()
      await expect(page.getByTestId('mymaps-picker')).toHaveCount(0)
      const top = page.getByTestId('run-top')
      await expect(top.getByRole('button', { name: 'Switch battle map' })).toContainText('Bandit Camp')

      const fromMyMaps = async (count: number) => {
        const before = new Set((await readTable(page, 'scenes')).map((s) => s.id))
        await top.getByRole('button', { name: 'Switch battle map' }).click()
        await page.getByRole('menuitem', { name: 'From My maps' }).click()
        await page.getByTestId('mymaps-pick').click()
        await expect(page.getByTestId('mymaps-picker')).toHaveCount(0)
        await expect.poll(sceneCount).toBe(count)
        // The new copy is the one in the map pane.
        const copy = (await readTable(page, 'scenes')).find((s) => !before.has(s.id))!
        await expect.poll(() => page.evaluate((id) => localStorage.getItem(`codex.runMap.${id}`), campaignId)).toBe(copy.id)
      }

      // Docked, from the map switcher.
      await fromMyMaps(2)
      await expect(page).toHaveURL(new RegExp(`#/run/${campaignId}`))
      await expect(page.locator('.bm-studio.expanded')).toHaveCount(0)

      // In full screen: still there on the new copy, and Exit still leaves it.
      await page.getByTestId('map-fullscreen').click()
      await expect(page.locator('.bm-studio.expanded')).toBeVisible()
      await fromMyMaps(3)
      await expect(page.locator('.bm-studio.expanded')).toBeVisible()
      await top.getByRole('button', { name: 'Exit full screen' }).click()
      await expect(page.locator('.bm-studio.expanded')).toHaveCount(0)
      await expect.poll(() => page.evaluate(() => !!document.fullscreenElement)).toBe(false)
      expect(supabaseRequests.filter((u) => u.includes('shared_scene'))).toEqual([])
    })
  }

  test('From My maps in Run mode on a phone', async ({ page, supabaseRequests }) => {
    const campaignId = await newCampaign(page)
    await uploadMyMap(page, 'Bandit Camp')
    await page.setViewportSize({ width: 390, height: 844 })

    await page.goto(`/#/run/${campaignId}`)
    await page.getByRole('tab', { name: 'Battle Map' }).click()
    // With no map in the campaign yet.
    await page.getByRole('button', { name: 'From My maps' }).click()
    await page.getByTestId('mymaps-pick').click()
    await expect(page.getByLabel('Battle map name')).toHaveValue('Bandit Camp')
    // The phone map is full screen; adding another keeps it that way.
    await page.getByRole('button', { name: 'More actions' }).click()
    await page.getByRole('menuitem', { name: 'From My maps' }).click()
    await page.getByTestId('mymaps-pick').click()
    await expect(page.getByTestId('mymaps-picker')).toHaveCount(0)
    await expect.poll(async () => (await readTable(page, 'scenes')).length).toBe(2)
    await expect(page.locator('.bm-studio.expanded')).toBeVisible()
    await expect(page).toHaveURL(new RegExp(`#/run/${campaignId}`))
    expect(supabaseRequests.filter((u) => u.includes('shared_scene'))).toEqual([])
  })

  test('the demo has no My maps', async ({ page, supabaseRequests }) => {
    await page.addInitScript(() => sessionStorage.setItem('codex-demo', '1'))
    await page.goto('/#/tools/mymaps')
    await expect(page.getByTestId('mymaps-unavailable')).toBeVisible()
    await expect(page.getByRole('link', { name: 'My maps' })).toHaveCount(0)
    await page.goto('/#/campaign/demo-campaign-0001/battlemap')
    await expect(page.getByRole('button', { name: 'New Battle Map' })).toBeVisible()
    await expect(page.getByRole('button', { name: 'From My maps' })).toHaveCount(0)
    await page.goto('/#/run/demo-campaign-0001')
    await page.getByRole('button', { name: 'Switch battle map' }).click()
    await expect(page.getByRole('menuitem', { name: 'New map' })).toBeVisible()
    await expect(page.getByRole('menuitem', { name: 'From My maps' })).toHaveCount(0)
    expect(supabaseRequests).toEqual([])
  })
})

// The image's trip to the account and back, with the Storage endpoint faked. `bucket` false is
// the state before migration 0058 has run.
test.describe('my maps images', () => {
  test('stay usable without the bucket, upload once it exists, and come back on a device without them', async ({ page }) => {
    let bucket = false
    const files = new Map<string, Buffer>()
    const calls: string[] = []
    await newCampaign(page)
    await uploadMyMap(page, 'Ferry')
    await page.route(/\.supabase\.co\/storage\/v1\/object\/my-maps/, async (route) => {
      const req = route.request()
      const path = new URL(req.url()).pathname.split('/my-maps')[1].replace(/^\//, '')
      calls.push(`${req.method()} ${path}`)
      if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors })
      if (!bucket) return route.fulfill({ status: 400, headers: cors, json: { statusCode: '404', error: 'Bucket not found', message: 'Bucket not found' } })
      if (req.method() === 'POST') {
        files.set(path, req.postDataBuffer() ?? Buffer.from(''))
        return route.fulfill({ status: 200, headers: cors, json: { Key: `my-maps/${path}` } })
      }
      // The "download": any image will do.
      return route.fulfill({ status: 200, headers: cors, contentType: 'image/png', body: await pngOfSize(page, 100, 60) })
    })
    const user = '11111111-2222-3333-4444-555555555555'
    const sync = () =>
      page.evaluate(async (u) => {
        const { syncMyMapImages } = await import(/* @vite-ignore */ ('/src/lib/myMaps.ts' as string))
        await syncMyMapImages(u)
      }, user)

    await sync()
    let [image] = await readTable(page, 'myMapImages')
    expect(image.uploadedFor).toBeUndefined()
    expect(String(image.dataUrl)).toMatch(/^data:image\//)

    bucket = true
    await sync()
    ;[image] = await readTable(page, 'myMapImages')
    expect(image.uploadedFor).toBe(user)
    expect([...files.keys()]).toEqual([`${user}/${image.id}.webp`])

    // A device that has the entry but not the image fetches it.
    await page.evaluate(async (id) => {
      const { db } = await import(/* @vite-ignore */ ('/src/db/db.ts' as string))
      await db.myMapImages.delete(id)
    }, image.id)
    await sync()
    const [back] = await readTable(page, 'myMapImages')
    expect(back).toMatchObject({ id: image.id, uploadedFor: user })
    expect(String(back.thumbUrl)).toMatch(/^data:image\//)

    // An entry deleted elsewhere takes this device's image with it.
    await page.evaluate(async (id) => {
      const { db } = await import(/* @vite-ignore */ ('/src/db/db.ts' as string))
      await db.myMaps.delete(id)
    }, image.id)
    await sync()
    expect(await readTable(page, 'myMapImages')).toEqual([])
  })
})
