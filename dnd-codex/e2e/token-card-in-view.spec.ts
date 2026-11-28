import { test, expect } from './fixtures'
import type { Page } from '@playwright/test'

// The card that opens on a token, with the condition chips or list open, stays fully inside the
// visible map and the window (T-136 follow-up). Checked with the token in the middle and pushed
// into each corner, for a player (demo) and for the DM, on desktop, a phone in portrait and in
// landscape, and in full screen. Demo data only.

type Size = { n: string; w: number; h: number; touch: boolean }
const SIZES: Size[] = [
  { n: 'desktop', w: 1440, h: 900, touch: false },
  { n: 'phone portrait', w: 390, h: 844, touch: true },
  { n: 'phone landscape', w: 844, h: 390, touch: true },
]

async function expectInView(page: Page, label: string) {
  const panel = page.getByTestId('token-panel')
  await expect(panel, label).toBeVisible()
  const r = await page.evaluate(() => {
    const el = document.querySelector('[data-testid=token-panel]') as HTMLElement
    const b = el.getBoundingClientRect()
    const map = (el.offsetParent as HTMLElement).getBoundingClientRect()
    return {
      b: { l: b.left, t: b.top, r: b.right, bt: b.bottom },
      map: { l: Math.max(0, map.left), t: Math.max(0, map.top), r: Math.min(innerWidth, map.right), bt: Math.min(innerHeight, map.bottom) },
    }
  })
  const tol = 1
  expect(r.b.l, `${label}: left`).toBeGreaterThanOrEqual(r.map.l - tol)
  expect(r.b.t, `${label}: top`).toBeGreaterThanOrEqual(r.map.t - tol)
  expect(r.b.r, `${label}: right`).toBeLessThanOrEqual(r.map.r + tol)
  expect(r.b.bt, `${label}: bottom`).toBeLessThanOrEqual(r.map.bt + tol)
}

async function joinDemo(page: Page) {
  await page.addInitScript(() => sessionStorage.setItem('codex-demo', '1'))
  await page.goto('/#/player/demo-player-campaign-0001/session')
  await expect(page.locator('.tabletop-view')).toBeVisible()
  const toggle = page.getByTestId('demo-controls-toggle').first()
  await toggle.click()
  await page.getByTestId('demo-ask').first().click()
  await toggle.click()
  await page.getByTestId('initiative-strip').getByTestId('join-initiative').first().click()
  await page.getByTestId('join-submit').click()
  await expect(page.getByTestId('strip-chip').first()).toBeVisible()
}

const selectOwn = async (page: Page) => {
  const b = (await page.locator('.tabletop-view g.tabletop-token.own').first().boundingBox())!
  await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2)
}

for (const size of SIZES) {
  test.describe(`player token card, ${size.n}`, () => {
    test.use({ isMobile: size.touch, hasTouch: size.touch })
    test('stays in view in the middle and in every corner, chips open', async ({ page }) => {
      await page.setViewportSize({ width: size.w, height: size.h })
      await joinDemo(page)
      await selectOwn(page)
      await page.getByTestId('token-conditions-toggle').click()
      await page.getByTestId('my-conditions').last().getByRole('button', { name: 'Poisoned' }).click()
      await page.getByTestId('my-conditions').last().getByRole('button', { name: 'Prone' }).click()
      await expectInView(page, `${size.n} middle`)
      // Push the token into each corner with the arrow keys (the board keeps focus after a click).
      for (const [first, second] of [['ArrowLeft', 'ArrowUp'], ['ArrowRight', 'ArrowDown'], ['ArrowLeft', 'ArrowDown'], ['ArrowRight', 'ArrowUp']]) {
        await page.locator('.tabletop-view').focus()
        await page.keyboard.press(first, { delay: 5 })
        for (let i = 0; i < 40; i++) await page.keyboard.press(first)
        for (let i = 0; i < 40; i++) await page.keyboard.press(second)
        if (!(await page.getByTestId('token-panel').count())) await selectOwn(page)
        await expectInView(page, `${size.n} ${first}/${second}`)
      }
    })
  })
}

test.describe('player token card in full screen', () => {
  test('phone landscape full screen', async ({ page }) => {
    await page.setViewportSize({ width: 844, height: 390 })
    await joinDemo(page)
    await page.getByRole('button', { name: 'Full screen' }).first().click()
    await expect(page.locator('.player-live-board.expanded')).toBeVisible()
    await selectOwn(page)
    await page.getByTestId('token-conditions-toggle').click()
    await expectInView(page, 'full screen')
  })
})

test.describe('DM token card', () => {
  for (const size of SIZES) {
    test(`condition list stays in view (${size.n})`, async ({ page }) => {
      await page.setViewportSize({ width: size.w, height: size.h })
      await page.addInitScript(() => sessionStorage.setItem('codex-demo', '1'))
      await page.goto('/#/campaign/demo-campaign-0001/battlemap')
      await page.locator('.battlemap-maps .list-row').first().click()
      await expect(page.getByTestId('bm-studio')).toBeVisible()
      const b = (await page.locator('.tabletop-view g.tabletop-token').first().boundingBox())!
      await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2)
      const add = page.locator('.tabletop-quickcombat').getByRole('button', { name: 'Add to combat' })
      if (await add.count()) await add.click()
      await page.locator('.tabletop-quickcombat .combat-cond-add').click()
      await expectInView(page, `DM ${size.n}`)
    })
  }
})
