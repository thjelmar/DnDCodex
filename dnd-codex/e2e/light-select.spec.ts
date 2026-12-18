import { test, expect } from './fixtures'
import type { Locator, Page } from '@playwright/test'

// T-260: clicking on or near a light selects it instead of stacking a new one on it.

async function openLodge(page: Page) {
  await page.goto('/#/')
  await page.getByRole('button', { name: 'Try the live demo' }).click()
  await expect(page.locator('.demo-banner')).toBeVisible()
  await page.goto('/#/campaign/demo-campaign-0001/battlemap')
  await page.locator('.battlemap-maps .list-row', { hasText: 'The Thornwood Lodge' }).click()
  await expect(page.getByTestId('bm-studio')).toBeVisible()
}

const lights = (page: Page) => page.getByTestId('overlay-light')
const dot = async (l: Locator) => {
  const b = (await l.locator('circle').last().boundingBox())!
  return { x: b.x + b.width / 2, y: b.y + b.height / 2 }
}

test('a click on or near a light selects it, on or off, in the tool and in plain edit', async ({ page, supabaseRequests }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await openLodge(page)
  // Plain edit: the markers are there, and clicking one picks it.
  await expect(lights(page)).toHaveCount(7)
  const at = await dot(lights(page).nth(1))
  await page.mouse.click(at.x + 14, at.y)
  await expect(page.getByTestId('light-selected')).toBeVisible()
  await expect(lights(page)).toHaveCount(7)

  // Switched off, then zoomed out: still shown, and a near miss still selects.
  await page.getByTestId('light-selected').getByLabel('On').uncheck()
  await page.getByTestId('light-bar').getByRole('button', { name: 'Done' }).click()
  await expect(lights(page).nth(1)).toHaveAttribute('data-on', 'false')
  for (let i = 0; i < 4; i++) await page.getByTitle('Zoom out').click()
  const far = await dot(lights(page).nth(1))
  await page.mouse.click(far.x + 16, far.y + 4)
  await expect(page.getByTestId('light-selected')).toBeVisible()
  await expect(page.getByTestId('light-selected').getByLabel('On')).not.toBeChecked()
  await page.mouse.click(far.x - 15, far.y)
  await expect(lights(page)).toHaveCount(7)
  expect(supabaseRequests).toEqual([])
})

test.describe('touch', () => {
  test.use({ hasTouch: true })
  test('a tap near a light selects it', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await openLodge(page)
    const at = await dot(lights(page).nth(1))
    await page.touchscreen.tap(at.x + 14, at.y)
    await expect(page.getByTestId('light-selected')).toBeVisible()
    await page.touchscreen.tap(at.x - 14, at.y)
    await expect(lights(page)).toHaveCount(7)
  })
})
