import { test, expect } from './fixtures'

// T-133: a player's own-turn range ring routes around other tokens. Demo session only:
// no sign-in, no Supabase request. Thalia (the player) stands at 4,7 with 30 ft;
// Brother Corin, an ally, stands at 4,9. Cells are 70 px.

const URL = '/#/player/demo-player-campaign-0001/session'
const cell = (c: number, r: number) => `M${c * 70} ${r * 70}h`

test('the player\'s ring passes through an ally but never stops on its square', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 })
  await page.addInitScript(() => sessionStorage.setItem('codex-demo', '1'))
  await page.goto(URL)
  await expect(page.locator('.tabletop-view')).toBeVisible()
  const toggle = page.getByTestId('demo-controls-toggle').first()
  await toggle.click()
  await page.getByTestId('demo-ask').first().click()
  await toggle.click()
  await page.getByTestId('initiative-strip').getByTestId('join-initiative').first().click()
  await page.getByTestId('join-submit').click()
  await toggle.click()
  await page.getByTestId('demo-start').first().click()
  // Step through the order until it is Thalia's turn and her ring shows.
  const ring = page.getByTestId('range-ring')
  for (let i = 0; i < 8 && (await ring.count()) === 0; i++) {
    await page.getByTestId('demo-next').first().click()
  }
  await expect(ring).toHaveAttribute('data-squares', '6')
  const d = (await ring.getAttribute('d')) ?? ''
  expect(d).toContain(cell(4, 8))
  expect(d).not.toContain(cell(4, 9)) // Corin's square
  expect(d).toContain(cell(4, 10)) // past Corin
})
