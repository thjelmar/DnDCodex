import { test, expect } from './fixtures'
import type { Page } from '@playwright/test'

// T-187: when tokens stand side by side, their labels stay readable. A token's damage sits inside
// the top of the token, and neighbors' name labels never overlap; the full name shows on the
// selected token (tap on a phone) and in the hover title. Demo data only: the demo scene's second
// Thug (col 8) and Mordrek (col 9) stand next to each other on row 6.

const LONG_A = 'Brannoc Valewright the Bold'
const LONG_B = 'Rotfang goblin skirmisher'
const SHOTS = process.env.T187_SHOTS // a folder: save screenshots there (not part of the check)

async function setup(page: Page, size: { width: number; height: number }) {
  // Set up at desktop size (the phone layout tucks the inspector away), then switch.
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.addInitScript(() => sessionStorage.setItem('codex-demo', '1'))
  await page.goto('/#/campaign/demo-campaign-0001/battlemap')
  await page.locator('.battlemap-maps .list-row', { hasText: 'The Gilded Stag — Brawl' }).click()
  await expect(page.getByTestId('bm-studio')).toBeVisible()
  const insp = page.getByTestId('bm-inspector')
  for (const [from, to, nth] of [['Thug', LONG_A, 1], ['Mordrek', LONG_B, 0]] as const) {
    await insp.getByRole('button', { name: `Add ${from} to initiative` }).nth(nth).click()
    await insp.locator('.bm-row', { hasText: from }).nth(nth).locator('.bm-row-main').click()
    await page.locator('.tabletop-quickcombat').getByLabel('Damage or heal amount').fill('11')
    await page.locator('.tabletop-quickcombat').getByRole('button', { name: 'Damage' }).click()
    const label = page.locator('.bm-detail').getByLabel('Label')
    await label.fill(to)
  }
  await page.keyboard.press('Escape')
  await page.locator('.tabletop-view').click({ position: { x: 5, y: 5 } })
  await page.setViewportSize(size)
}

type Box = { x: number; y: number; width: number; height: number }
const overlap = (a: Box, b: Box) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height

/** Each damaged token's damage text sits inside the top half of its own token; the two name
 *  labels (text and background pill) don't intersect. */
async function expectReadable(page: Page) {
  const tokens = page.locator('g.tabletop-token').filter({ has: page.locator('.tabletop-dmg') })
  await expect(tokens).toHaveCount(2)
  const names: Box[] = []
  for (let i = 0; i < 2; i++) {
    const g = tokens.nth(i)
    await expect(g.locator('text.tabletop-dmg')).toHaveText('−11')
    // getBoundingClientRect, not boundingBox(): WebKit's boundingBox() misplaces SVG text.
    const rect = (sel: string) => g.locator(sel).first().evaluate((e) => {
      const r = e.getBoundingClientRect()
      return { x: r.x, y: r.y, width: r.width, height: r.height }
    })
    const body = await rect(':scope > circle')
    const dmg = await rect('text.tabletop-dmg')
    expect(dmg.x, 'damage left edge inside the token').toBeGreaterThanOrEqual(body.x - 0.5)
    expect(dmg.x + dmg.width, 'damage right edge inside the token').toBeLessThanOrEqual(body.x + body.width + 0.5)
    expect(dmg.y, 'damage top inside the token').toBeGreaterThanOrEqual(body.y - 0.5)
    expect(dmg.y + dmg.height / 2, 'damage in the top half').toBeLessThanOrEqual(body.y + body.height / 2)
    names.push(await rect('text.tabletop-label'), await rect('.tabletop-name-bg'))
  }
  expect(overlap(names[0], names[2]), 'name texts overlap').toBe(false)
  expect(overlap(names[1], names[3]), 'name pills overlap').toBe(false)
  // The hover title still carries the full name.
  expect((await tokens.locator('title').allTextContents()).sort()).toEqual([LONG_A, LONG_B])
}

async function shot(page: Page, name: string) {
  if (!SHOTS) return
  const box = (await page.locator('g.tabletop-token').filter({ has: page.locator('title', { hasText: LONG_A }) }).boundingBox())!
  const pad = Math.max(120, box.width * 2.2)
  await page.screenshot({ path: `${SHOTS}/${name}.png`, clip: { x: Math.max(0, box.x - pad), y: Math.max(0, box.y - pad * 0.7), width: pad * 2 + box.width * 2, height: pad * 1.6 } })
}

for (const [name, size] of [
  ['desktop', { width: 1440, height: 900 }],
  ['phone', { width: 390, height: 844 }],
] as const) {
  test(`adjacent damaged tokens keep readable labels, DM and player view, ${name}`, async ({ page }) => {
    await setup(page, size)
    await expectReadable(page)
    await shot(page, `dm-${name}`)
    // Tapping a token shows its full name on top of its neighbors.
    const a = page.locator('g.tabletop-token').filter({ has: page.locator('title', { hasText: LONG_A }) })
    await a.locator(':scope > circle').first().click()
    await expect(a.locator('text.tabletop-label')).toHaveText(LONG_A)
    await shot(page, `dm-${name}-tapped`)
    await page.keyboard.press('Escape')
    // The player view (the DM's preview) shows enemies' damage the same way.
    await page.getByRole('button', { name: /Preview/ }).click()
    await page.locator('.tabletop-view').click({ position: { x: 5, y: 5 } })
    await expectReadable(page)
    await shot(page, `player-${name}`)
  })
}
