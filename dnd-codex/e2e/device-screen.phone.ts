import { test, expect } from './fixtures'
import type { Page } from '@playwright/test'

// Phone device projects only (T-312). Other phone specs set their own window size, so this one
// never does: it runs at the device profile's own screen, with real taps. The .phone.ts name
// keeps it out of the desktop `chromium` and `webkit` projects. Demo data only.

const CAMPAIGN = 'demo-campaign-0001'

async function openDemo(page: Page, hash: string): Promise<void> {
  await page.addInitScript(() => sessionStorage.setItem('codex-demo', '1'))
  await page.goto(`/#/${hash}`)
}

/** Neither the document nor the app's scroll container may be wider than the screen. */
async function expectNoSideScroll(page: Page): Promise<void> {
  const extra = await page.evaluate(() => {
    const main = document.querySelector('.main')
    return {
      document: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      main: main ? main.scrollWidth - main.clientWidth : 0,
    }
  })
  expect(extra).toEqual({ document: 0, main: 0 })
}

test('the app sees a touch phone and uses the phone menu, opened and followed by tapping', async ({ page }) => {
  await openDemo(page, `campaign/${CAMPAIGN}`)
  await expect(page.locator('.ov-hero')).toBeVisible({ timeout: 20_000 })
  const device = await page.evaluate(() => ({ coarse: matchMedia('(pointer: coarse)').matches, dense: devicePixelRatio >= 2 }))
  expect(device).toEqual({ coarse: true, dense: true })
  await expectNoSideScroll(page)
  await page.getByRole('button', { name: 'Open menu' }).tap()
  await page.locator('.sidebar').getByRole('link', { name: 'World', exact: true }).tap()
  await expect(page).toHaveURL(/\/notes$/)
  await expectNoSideScroll(page)
})

test('Run mode and a battle map fit the screen', async ({ page }) => {
  await openDemo(page, `run/${CAMPAIGN}`)
  await expect(page.locator('.run-page')).toBeVisible({ timeout: 20_000 })
  await expectNoSideScroll(page)
  await page.goto(`/#/campaign/${CAMPAIGN}/battlemap`)
  await page.locator('.battlemap-maps .list-row', { hasText: 'The Gilded Stag — Brawl' }).tap()
  await expect(page.locator('.tabletop-view')).toBeVisible()
  await expectNoSideScroll(page)
})
