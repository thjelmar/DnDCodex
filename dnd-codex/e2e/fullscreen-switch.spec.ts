import { test, expect } from './fixtures'
import type { Page } from '@playwright/test'

// T-234: changing maps from full screen stays in full screen. Uses the demo campaign, which
// has several maps and a door from the town to the tavern.

const BATTLEMAP = '/#/campaign/demo-campaign-0001/battlemap'
const RUN = '/#/run/demo-campaign-0001'

const studio = (page: Page) => page.locator('.bm-studio.expanded')
const inBrowserFullscreen = (page: Page) => page.evaluate(() => !!document.fullscreenElement)

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => sessionStorage.setItem('codex-demo', '1'))
})

async function openTown(page: Page) {
  await page.goto(BATTLEMAP)
  await page.locator('.battlemap-maps .list-row', { hasText: 'Caldemar' }).click()
  await expect(page.getByLabel('Battle map name')).toHaveValue(/Caldemar/)
}

async function goFullScreen(page: Page) {
  await page.getByTestId('map-fullscreen').click()
  await expect(studio(page)).toBeVisible()
  await expect.poll(() => inBrowserFullscreen(page)).toBe(true)
}

/** Still full screen, both the page layout and the browser. */
async function expectFullScreen(page: Page) {
  // Settle first: the old editor lets go of full screen as it unmounts.
  await page.waitForTimeout(300)
  await expect(studio(page)).toBeVisible()
  expect(await inBrowserFullscreen(page)).toBe(true)
}

async function expectExited(page: Page) {
  await expect(studio(page)).toHaveCount(0)
  await expect.poll(() => inBrowserFullscreen(page)).toBe(false)
}

async function pickOtherMap(page: Page) {
  const before = await page.getByLabel('Battle map name').inputValue()
  await page.getByRole('button', { name: 'Switch battle map' }).click()
  await page.getByRole('menuitemradio', { checked: false }).first().click()
  await expect(page.getByLabel('Battle map name')).not.toHaveValue(before)
}

/** Run mode has no map name box: the switcher shows the name. */
const runSwitcher = (page: Page) => page.getByRole('button', { name: 'Switch battle map' })

for (const [label, size] of [
  ['desktop', { width: 1440, height: 900 }],
  ['tablet', { width: 1024, height: 768 }],
] as const) {
  test.describe(label, () => {
    test.use({ viewport: size })

    test('Battle Map tab: switching maps and New map stay in full screen', async ({ page }) => {
      await openTown(page)
      await goFullScreen(page)

      await pickOtherMap(page)
      await expectFullScreen(page)
      await pickOtherMap(page)
      await expectFullScreen(page)

      await page.getByRole('button', { name: 'New battle map' }).click()
      await expect(page.getByLabel('Battle map name')).toHaveValue(/^Battle Map \d+$/)
      await expectFullScreen(page)

      await page.getByTestId('map-fullscreen').first().click()
      await expectExited(page)
    })

    test('Run mode: switching maps and New map stay in full screen', async ({ page }) => {
      await page.goto(RUN)
      await goFullScreen(page)

      const before = (await runSwitcher(page).textContent()) ?? ''
      await runSwitcher(page).click()
      await page.getByRole('menuitemradio', { checked: false }).first().click()
      await expect(runSwitcher(page)).not.toHaveText(before)
      await expectFullScreen(page)

      await runSwitcher(page).click()
      await page.getByRole('menuitem', { name: 'New map' }).click()
      await expect(runSwitcher(page)).toContainText(/Battle Map \d+/)
      await expectFullScreen(page)

      await page.getByTestId('run-top').getByRole('button', { name: 'Exit full screen' }).click()
      await expectExited(page)
    })
  })
}

test('opening a door and leaving it stay in full screen', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await openTown(page)
  await goFullScreen(page)

  await page.locator('.tabletop-token', { has: page.locator('title', { hasText: /^Door/ }) }).dblclick()
  await expect(page.getByLabel('Battle map name')).toHaveValue(/Gilded Stag/)
  await expectFullScreen(page)

  await expect(page.locator('.door-clip')).toHaveCount(0) // the zoom has finished
  // Leave is reachable without giving up full screen (a real click fails if the board covers it).
  await page.getByTestId('door-leave').click()
  await expect(page.getByLabel('Battle map name')).toHaveValue(/Caldemar/)
  await expectFullScreen(page)

  await page.getByTestId('map-fullscreen').first().click()
  await expectExited(page)
})

test('leaving the page after switching maps releases browser full screen', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await openTown(page)
  await goFullScreen(page)
  await pickOtherMap(page)
  await expectFullScreen(page)

  await page.evaluate(() => {
    location.hash = '#/campaign/demo-campaign-0001'
  })
  await expect.poll(() => inBrowserFullscreen(page)).toBe(false)
})

test('phone: switching maps from More stays in full screen', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await openTown(page)
  const more = () => page.getByRole('button', { name: 'More actions' }).click()
  await more()
  await page.getByRole('menuitem', { name: 'Full screen', exact: true }).click()
  await expect(studio(page)).toBeVisible()
  await expect.poll(() => inBrowserFullscreen(page)).toBe(true)

  await more()
  await page.getByRole('menuitemradio', { checked: false }).first().click()
  await expect(page.getByLabel('Battle map name')).not.toHaveValue(/Caldemar/)
  await expectFullScreen(page)

  await more()
  await page.getByRole('menuitem', { name: 'New map' }).click()
  await expect(page.getByLabel('Battle map name')).toHaveValue(/^Battle Map \d+$/)
  await expectFullScreen(page)

  await more()
  await page.getByRole('menuitem', { name: 'Exit full screen' }).click()
  await expectExited(page)
})
