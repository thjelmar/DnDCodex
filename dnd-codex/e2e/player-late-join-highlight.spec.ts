import { test, expect } from './fixtures'
import type { Page } from '@playwright/test'

// T-134: when combat starts and the player is not in the order, Join initiative gets the same
// highlight as when the DM asks for initiative. It clears once the player joins or combat ends.

test.describe.configure({ timeout: 90000 })

const SIZES = [
  { name: 'desktop', width: 1440, height: 900 },
  { name: 'phone', width: 390, height: 780 },
  { name: 'landscape', width: 844, height: 390 },
] as const

// The open Demo controls panel covers the turn strip in landscape, so open it only while using it.
async function controls(page: Page, open: boolean) {
  const t = page.getByTestId('demo-controls-toggle')
  if ((await t.getAttribute('aria-expanded')) !== String(open)) await t.click()
}

async function openDemoPlayer(page: Page) {
  await page.goto('/#/')
  await page.getByRole('button', { name: 'Try the live demo' }).click()
  await expect(page.locator('.demo-banner')).toBeVisible()
  await page.getByTestId('demo-player-entry').click()
  await expect(page).toHaveURL(/#\/player\/demo-player-campaign-0001\/session/)
  await page.getByTestId('demo-controls-toggle').click()
}

for (const size of SIZES) {
  test(`demo: Join initiative is highlighted when combat starts without the player (${size.name})`, async ({ page, supabaseRequests }) => {
    await page.setViewportSize({ width: size.width, height: size.height })
    await openDemoPlayer(page)
    const strip = page.getByTestId('initiative-strip')
    const join = strip.getByTestId('join-initiative')

    // Start combat with no gathering phase: the player has no row.
    await page.getByTestId('demo-start').click()
    await controls(page, false)
    await expect(strip).toHaveClass(/asking/)
    await expect(join).toHaveClass(/pl-ask-btn/)

    // The same trigger as the DM's ask: the Initiative tab badge, where the tab bar shows.
    const tab = page.getByRole('tab', { name: /Initiative/ })
    if (await tab.isVisible()) await expect(page.getByTestId('initiative-badge')).toBeVisible()

    // Joining clears it.
    await join.click()
    await page.getByTestId('join-submit').click()
    await expect(strip).not.toHaveClass(/asking/)
    await expect(strip.locator('.pl-ask-btn')).toHaveCount(0)
    await expect(page.getByTestId('initiative-badge')).toHaveCount(0)

    // Ending combat leaves nothing highlighted.
    await controls(page, true)
    await page.getByTestId('demo-end').click()
    await controls(page, false)
    await expect(strip).toHaveCount(0)
    await expect(page.getByTestId('initiative-badge')).toHaveCount(0)
    expect(supabaseRequests).toEqual([])
  })
}

test('demo: the highlight clears when combat ends before the player joins, and the DM ask still works', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await openDemoPlayer(page)
  await page.getByTestId('demo-start').click()
  await expect(page.getByTestId('initiative-strip')).toHaveClass(/asking/)
  await page.getByTestId('demo-end').click()
  await expect(page.getByTestId('initiative-strip')).toHaveCount(0)
  await page.getByTestId('demo-ask').click()
  await expect(page.getByTestId('initiative-strip')).toHaveClass(/asking/)
  await expect(page.getByRole('tab', { name: /Initiative/ })).toBeVisible()
  await page.getByRole('tab', { name: /Initiative/ }).click()
  await page.getByTestId('demo-start').click()
  await expect(page.getByTestId('late-join-hint')).toBeVisible()
})
