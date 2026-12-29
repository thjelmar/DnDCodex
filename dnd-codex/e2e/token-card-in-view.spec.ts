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
  const measure = () =>
    page.evaluate(() => {
      const el = document.querySelector('[data-testid=token-panel]') as HTMLElement
      const b = el.getBoundingClientRect()
      const map = (el.offsetParent as HTMLElement).getBoundingClientRect()
      const m = { l: Math.max(0, map.left), t: Math.max(0, map.top), r: Math.min(innerWidth, map.right), bt: Math.min(innerHeight, map.bottom) }
      const tol = 1
      return [b.left >= m.l - tol ? '' : `left ${b.left} < ${m.l}`, b.top >= m.t - tol ? '' : `top ${b.top} < ${m.t}`, b.right <= m.r + tol ? '' : `right ${b.right} > ${m.r}`, b.bottom <= m.bt + tol ? '' : `bottom ${b.bottom} > ${m.bt}`].filter(Boolean).join('; ')
    })
  // The card fits itself in a layout effect and again when its size changes, so poll until it settles.
  await expect.poll(measure, { message: label, timeout: 5000 }).toBe('')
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
  test.describe(`player token card, ${size.n}`, { tag: size.n === 'desktop' ? '@not-phone' : [] }, () => {
    test.use({ isMobile: size.touch, hasTouch: size.touch })
    test('stays in view in the middle and in every corner, chips open', async ({ page }) => {
      // Over 160 key presses: 16 to 32 seconds on the iPhone profile (T-312).
      test.slow()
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
    test(`condition list stays in view (${size.n})`, { tag: size.n === 'desktop' ? '@not-phone' : [] }, async ({ page }) => {
      await page.setViewportSize({ width: size.w, height: size.h })
      await page.addInitScript(() => sessionStorage.setItem('codex-demo', '1'))
      await page.goto('/#/campaign/demo-campaign-0001/battlemap')
      await page.locator('.battlemap-maps .list-row', { hasText: 'The Gilded Stag — Brawl' }).click()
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

// The last chip can be reached on a small screen: the card scrolls (by finger) and Done stays visible.
for (const size of [{ n: 'portrait', w: 390, h: 844 }, { n: 'landscape', w: 844, h: 390 }]) {
  test.describe(`condition chips reachable, phone ${size.n}`, () => {
    test.use({ isMobile: true, hasTouch: true })
    test('Exhaustion scrolls into view inside the map and can be tapped', async ({ page, browserName }) => {
      await page.setViewportSize({ width: size.w, height: size.h })
      await joinDemo(page)
      const b = (await page.locator('.tabletop-view g.tabletop-token.own').first().boundingBox())!
      await page.touchscreen.tap(b.x + b.width / 2, b.y + b.height / 2)
      await page.getByTestId('token-conditions-toggle').tap()
      const chip = page.getByTestId('my-conditions').last().getByRole('button', { name: 'Exhaustion' })
      const panel = page.getByTestId('token-panel')
      // A finger swipe up inside the card scrolls it when it is taller than the space.
      await page.waitForTimeout(400)
      const before = await panel.evaluate((e) => e.scrollTop)
      const pb = (await panel.boundingBox())!
      // A real finger swipe needs Chromium's touch protocol; WebKit still checks the layout and the tap.
      const cdp = browserName === 'chromium' ? await page.context().newCDPSession(page) : null
      const tp = (x: number, y: number) => ({ x, y, id: 1 })
      await cdp?.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [tp(pb.x + pb.width / 2, pb.y + pb.height - 10)] })
      for (let i = 1; i <= 8; i++) await cdp?.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [tp(pb.x + pb.width / 2, pb.y + pb.height - 10 - i * 12)] })
      // The finger stops before it lifts. A fast lift starts a fling, and Chromium treats the next
      // tap as "stop the fling", not a click, so the chip tap below would never land.
      if (cdp) {
        await page.waitForTimeout(300)
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [tp(pb.x + pb.width / 2, pb.y + pb.height - 10 - 8 * 12)] })
      }
      await cdp?.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
      const scrollable = await panel.evaluate((e) => e.scrollHeight > e.clientHeight + 1)
      if (cdp && scrollable) expect(await panel.evaluate((e) => e.scrollTop)).toBeGreaterThan(before)
      await chip.scrollIntoViewIfNeeded()
      await expectInView(page, `${size.n} after scroll`)
      const r = await page.evaluate(() => {
        const panelEl = document.querySelector('[data-testid=token-panel]') as HTMLElement
        const map = (panelEl.offsetParent as HTMLElement).getBoundingClientRect()
        const c = Array.from(panelEl.querySelectorAll('button')).find((x) => x.textContent === 'Exhaustion')!.getBoundingClientRect()
        const done = (panelEl.querySelector('[data-testid=token-conditions-toggle]') as HTMLElement).getBoundingClientRect()
        const p = panelEl.getBoundingClientRect()
        return { chipIn: c.top >= Math.max(map.top, p.top) - 1 && c.bottom <= Math.min(map.bottom, innerHeight, p.bottom) + 1, doneIn: done.top >= p.top - 1 && done.bottom <= p.bottom + 1 }
      })
      expect(r.chipIn, 'Exhaustion is inside the card and the map').toBe(true)
      expect(r.doneIn, 'Done stays visible').toBe(true)
      await chip.tap()
      await expect(chip).toHaveAttribute('aria-pressed', 'true')
    })
  })
}
