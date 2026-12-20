import { test, expect } from './fixtures'
import { isPreviewSite } from '../src/lib/previewSite'
import type { Page } from '@playwright/test'

// The dev site and previews keep a way into the demo even with saved campaigns.
// The hostname decides, so these tests serve the local dev server under the real
// addresses. Every request is answered locally; nothing reaches either site.

const DEV = 'https://dev.dndcodex.pages.dev'
const LIVE = 'https://app.squonkstable.com'

async function serveAs(page: Page, origin: string, local: string) {
  await page.routeWebSocket(/pages\.dev|squonkstable\.com/, () => {})
  await page.route(`${origin}/**`, async (route) => {
    const url = route.request().url().replace(origin, local)
    await route.fulfill({ response: await route.fetch({ url }) })
  })
}

async function createCampaign(page: Page, name: string) {
  await page.getByRole('button', { name: 'Start a campaign' }).click()
  await page.getByPlaceholder('Curse of the Shattered Crown').fill(name)
  await page.getByRole('button', { name: 'Create', exact: true }).click()
  await expect(page).toHaveURL(/#\/campaign\/[^/]+/)
}

/** Every row of every table in the real database. A string so the e2e config needs no DOM types. */
const DUMP_REAL_DB = `new Promise((resolve, reject) => {
  const open = indexedDB.open('dnd-codex')
  open.onerror = () => reject(open.error)
  open.onsuccess = () => {
    const db = open.result
    const names = [...db.objectStoreNames].sort()
    const tx = db.transaction(names, 'readonly')
    const out = {}
    for (const n of names) {
      const req = tx.objectStore(n).getAll()
      req.onsuccess = () => { out[n] = req.result }
    }
    tx.oncomplete = () => { db.close(); resolve(JSON.stringify(names.map((n) => [n, out[n]]))) }
  }
})`

test.describe('demo on the dev site', () => {
  // A request can still be in flight when a test ends; that is not a failure.
  test.afterEach(({ page }) => page.unrouteAll({ behavior: 'ignoreErrors' }))

  test('only the dev site and previews count', () => {
    expect(isPreviewSite('dev.dndcodex.pages.dev')).toBe(true)
    expect(isPreviewSite('abc123.dndcodex.pages.dev')).toBe(true)
    expect(isPreviewSite('dndcodex.pages.dev')).toBe(false)
    expect(isPreviewSite('app.squonkstable.com')).toBe(false)
    expect(isPreviewSite('evildndcodex.pages.dev')).toBe(false)
    expect(isPreviewSite('localhost')).toBe(false)
  })

  test('with saved campaigns, entering and leaving the demo leaves them untouched', async ({ page, baseURL }) => {
    await serveAs(page, DEV, baseURL!)
    await page.goto(`${DEV}/#/`)
    await createCampaign(page, 'My Saved Game')
    await page.goto(`${DEV}/#/`)
    await expect(page.locator('.home-ccard', { hasText: 'My Saved Game' })).toBeVisible()
    const before = await page.evaluate(DUMP_REAL_DB)
    expect(before).toContain('My Saved Game')

    await page.getByRole('button', { name: /Try the live demo/ }).click()
    await expect(page.locator('.demo-banner')).toBeVisible()
    await expect(page.locator('.home-ccard').first()).toBeVisible()
    await expect(page.getByText('My Saved Game')).toHaveCount(0)
    // No second way in while already in the demo.
    await expect(page.getByRole('button', { name: /Try the live demo/ })).toHaveCount(0)
    expect(await page.evaluate(DUMP_REAL_DB)).toBe(before)

    await page.getByRole('button', { name: 'Exit to the real site' }).click()
    await expect(page.locator('.demo-banner')).toHaveCount(0)
    await expect(page.locator('.home-ccard', { hasText: 'My Saved Game' })).toBeVisible()
    expect(await page.evaluate(DUMP_REAL_DB)).toBe(before)
  })

  test('the live site shows no demo entry once a campaign is saved', async ({ page, baseURL }) => {
    await serveAs(page, LIVE, baseURL!)
    await page.goto(`${LIVE}/#/`)
    await createCampaign(page, 'My Saved Game')
    await page.goto(`${LIVE}/#/`)
    await expect(page.locator('.home-ccard', { hasText: 'My Saved Game' })).toBeVisible()
    await expect(page.getByRole('button', { name: /live demo/ })).toHaveCount(0)
  })
})
