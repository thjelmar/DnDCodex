import { test, expect } from './fixtures'
import type { Page } from '@playwright/test'

// T-135 in the demo: the player joins after Demo controls start combat. The order is Goblin 15
// (acting), Brother Corin 12, Goblin Boss 9. Round 1: a roll above the actor takes the turn, a roll
// below waits. Round 2: the player slots in and the turn does not move.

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

async function startDemoCombat(page: Page) {
  await page.goto('/#/')
  await page.getByRole('button', { name: 'Try the live demo' }).click()
  await expect(page.locator('.demo-banner')).toBeVisible()
  await page.getByTestId('demo-player-entry').click()
  await page.getByTestId('demo-controls-toggle').click()
  await page.getByTestId('demo-start').click()
  await controls(page, false)
  await expect(page.getByTestId('strip-round')).toHaveText('Round 1')
}

async function join(page: Page, init: number) {
  await page.getByTestId('initiative-strip').getByTestId('join-initiative').click()
  await page.getByTestId('join-pop').getByRole('spinbutton', { name: 'Initiative' }).fill(String(init))
  await page.getByTestId('join-submit').click()
}

for (const size of SIZES) {
  test.describe(size.name, () => {
    test.use({ viewport: { width: size.width, height: size.height } })

    test('round 1, roll above the actor: the player takes the turn and End turn passes it on', async ({ page }) => {
      await startDemoCombat(page)
      await join(page, 20)
      await expect(page.getByTestId('your-turn')).toContainText('Thalia')
      await expect(page.getByTestId('end-turn')).toBeVisible()
      await page.getByTestId('end-turn').click()
      // End turn hands the turn to the next row (the Goblin, who was pushed back by the newcomer).
      await expect(page.getByTestId('your-turn')).toHaveCount(0, { timeout: 5000 })
      await expect(page.getByTestId('strip-round')).toHaveText('Round 1')
    })

    test('round 1, roll below the actor: the turn stays with the Goblin', async ({ page }) => {
      await startDemoCombat(page)
      await join(page, 3)
      await expect(page.getByTestId('initiative-strip').getByTestId('join-initiative')).toHaveCount(0)
      await expect(page.getByTestId('your-turn')).toHaveCount(0)
      await expect(page.getByTestId('initiative-strip')).toContainText('Goblin')
      await expect(page.getByTestId('strip-round')).toHaveText('Round 1')
    })

    test('round 2: a high roll slots in and the turn does not move', async ({ page }) => {
      await startDemoCombat(page)
      await controls(page, true)
      for (let i = 0; i < 3; i++) await page.getByTestId('demo-next').click()
      await controls(page, false)
      await expect(page.getByTestId('strip-round')).toHaveText('Round 2')
      await join(page, 20)
      await expect(page.getByTestId('your-turn')).toHaveCount(0)
      await expect(page.getByTestId('strip-round')).toHaveText('Round 2')
    })
  })
}

test('desktop: the dock lists the player first and marks the active row', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await startDemoCombat(page)
  await page.getByRole('tab', { name: /Initiative/ }).click()
  await join(page, 20)
  const rows = page.getByTestId('dock-row')
  await expect(rows.first()).toContainText('Thalia')
  await expect(rows.first()).toHaveAttribute('aria-current', 'step')
})
