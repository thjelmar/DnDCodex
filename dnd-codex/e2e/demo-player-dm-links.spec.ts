import { test, expect } from './fixtures'

// T-202: the invited player sees the links the DM set, read-only. In the demo the
// player campaign reads the demo DM campaign's links (D&D Beyond), with no Supabase call.

test('demo player: sees the DM links read-only, and only http(s) links', async ({ page, supabaseRequests }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/#/')
  await page.getByRole('button', { name: 'Try the live demo' }).click()
  await expect(page.locator('.demo-banner')).toBeVisible()
  await page.goto('/#/player/demo-player-campaign-0001')

  const dm = page.getByTestId('dm-links')
  await expect(dm).toBeVisible()
  const link = dm.getByRole('link', { name: /D&D Beyond/ })
  await expect(link).toHaveAttribute('href', 'https://www.dndbeyond.com/')
  // Read-only: no edit or remove buttons inside the DM's links.
  await expect(dm.getByRole('button')).toHaveCount(0)
  // No sideways scroll at phone width.
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
  await page.screenshot({ path: 'test-results/t202-player-390.png' })
  expect(supabaseRequests).toHaveLength(0)
})
