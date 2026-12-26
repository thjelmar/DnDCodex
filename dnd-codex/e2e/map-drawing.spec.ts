import { test, expect } from './fixtures'
import type { Page } from '@playwright/test'

// Drawing on the battle map (T-268). Demo data only; touch is synthetic pointer events, so a
// real iPhone still needs a check.

const CAMPAIGN = 'demo-campaign-0001'

async function openMap(page: Page, width = 1280, height = 800): Promise<void> {
  await page.setViewportSize({ width, height })
  await page.addInitScript(() => sessionStorage.setItem('codex-demo', '1'))
  await page.goto(`/#/campaign/${CAMPAIGN}/battlemap`)
  await page.locator('.battlemap-maps .list-row', { hasText: 'The Gilded Stag — Brawl' }).click()
  await expect(page.locator('.tabletop-view')).toBeVisible()
}

const drawings = (page: Page) => page.getByTestId('drawing')
const bar = (page: Page) => page.getByTestId('draw-bar')

/** A point on the board, as a fraction of the part the toolbar doesn't cover. */
async function at(page: Page, fx: number, fy: number) {
  const view = (await page.locator('.tabletop-view').boundingBox())!
  const tools = await bar(page).boundingBox()
  const top = tools && tools.y >= view.y && tools.y < view.y + view.height / 2 ? tools.y + tools.height : view.y
  return { x: view.x + view.width * fx, y: top + (view.y + view.height - top) * fy }
}

async function swipe(page: Page, from: [number, number], to: [number, number]) {
  const a = await at(page, ...from)
  const b = await at(page, ...to)
  await page.mouse.move(a.x, a.y)
  await page.mouse.down()
  await page.mouse.move((a.x + b.x) / 2, (a.y + b.y) / 2 + 12, { steps: 4 })
  await page.mouse.move(b.x, b.y, { steps: 4 })
  await page.mouse.up()
}

const pick = (page: Page, name: string) => bar(page).getByRole('button', { name, exact: true }).click()

test('draws each shape, erases, undoes and clears', async ({ page, supabaseRequests }) => {
  await openMap(page)
  await page.getByTestId('tool-draw').or(page.getByRole('button', { name: 'Draw', exact: true })).first().click()
  await expect(bar(page)).toBeVisible()

  await swipe(page, [0.2, 0.2], [0.4, 0.3])
  for (const [name, color, y] of [['Line', 'Yellow', 0.4], ['Arrow', 'Blue', 0.5], ['Box', 'Green', 0.6], ['Circle', 'White', 0.75]] as const) {
    await pick(page, name)
    await pick(page, color)
    await swipe(page, [0.2, y], [0.35, y + 0.05])
  }
  await expect(drawings(page)).toHaveCount(5)

  await expect(page.locator('[data-testid="drawing"][data-shape="arrow"]')).toHaveCount(1)
  await page.screenshot({ path: 'test-results/map-drawing-dm.png' })

  // The eraser takes out a whole drawing, wherever on its line it is touched.
  await pick(page, 'Eraser')
  const a = await at(page, 0.2, 0.4)
  await page.mouse.click(a.x, a.y)
  await expect(drawings(page)).toHaveCount(4)
  await expect(page.locator('[data-testid="drawing"][data-shape="line"]')).toHaveCount(0)

  await pick(page, 'Undo')
  await expect(drawings(page)).toHaveCount(3)
  await page.keyboard.press('Control+z')
  await expect(drawings(page)).toHaveCount(2)

  // Player preview still shows them, without the toolbar.
  await page.getByRole('button', { name: /Preview/ }).click()
  await expect(bar(page)).toHaveCount(0)
  await expect(drawings(page)).toHaveCount(2)

  expect(supabaseRequests).toEqual([])
})

test('drawings are saved with their map', async ({ page }) => {
  await openMap(page)
  await page.getByTestId('tool-draw').or(page.getByRole('button', { name: 'Draw', exact: true })).first().click()
  await swipe(page, [0.2, 0.2], [0.4, 0.4])
  await expect(drawings(page)).toHaveCount(1)
  const maps = page.getByRole('button', { name: 'Switch battle map' })
  await maps.click()
  await page.getByRole('menuitemradio').filter({ hasNotText: 'The Gilded Stag — Brawl' }).first().click()
  await expect(drawings(page)).toHaveCount(0)
  await maps.click()
  await page.getByRole('menuitemradio', { name: 'The Gilded Stag — Brawl' }).click()
  await expect(drawings(page)).toHaveCount(1)
})

test('clear all asks first', async ({ page }) => {
  await openMap(page)
  await page.getByTestId('tool-draw').or(page.getByRole('button', { name: 'Draw', exact: true })).first().click()
  await swipe(page, [0.2, 0.2], [0.4, 0.4])
  await swipe(page, [0.2, 0.5], [0.4, 0.6])
  await pick(page, 'Clear all')
  await page.getByRole('dialog').getByRole('button', { name: 'Clear all' }).click()
  await expect(drawings(page)).toHaveCount(0)
})

test('phone: one finger draws without panning, two fingers zoom without drawing', async ({ page }) => {
  await openMap(page, 375, 812)
  await page.getByTestId('tool-draw').or(page.getByRole('button', { name: 'Draw', exact: true })).first().click()
  const view = page.locator('.tabletop-view')
  const board = page.locator('.tabletop-view svg > g').first()
  const finger = async (type: string, id: number, fx: number, fy: number) => {
    const p = await at(page, fx, fy)
    await view.dispatchEvent(type, { pointerId: id, pointerType: 'touch', isPrimary: id === 1, button: 0, buttons: type === 'pointerup' ? 0 : 1, clientX: p.x, clientY: p.y })
    await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))))
  }
  const before = await board.getAttribute('transform')
  await finger('pointerdown', 1, 0.3, 0.3)
  await finger('pointermove', 1, 0.6, 0.5)
  await finger('pointerup', 1, 0.6, 0.5)
  await expect(drawings(page)).toHaveCount(1)
  expect(await board.getAttribute('transform')).toBe(before)

  await finger('pointerdown', 1, 0.4, 0.5)
  await finger('pointerdown', 2, 0.6, 0.6)
  await finger('pointermove', 2, 0.8, 0.8)
  await finger('pointerup', 2, 0.8, 0.8)
  await finger('pointerup', 1, 0.4, 0.5)
  expect(await board.getAttribute('transform')).not.toBe(before)
  await expect(drawings(page)).toHaveCount(1)
  // The toolbar leaves most of the map free.
  const view2 = (await view.boundingBox())!
  expect((await bar(page).boundingBox())!.height).toBeLessThan(view2.height * 0.4)
  await page.screenshot({ path: 'test-results/map-drawing-phone.png' })
})
