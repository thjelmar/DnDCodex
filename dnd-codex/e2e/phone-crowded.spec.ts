import { test, expect } from './fixtures'
import type { Page } from '@playwright/test'

// Phone revamp stage 5 (T-289): on a phone the NPC, location, item and character editors put one
// field on each line, Items shows a card for each item, the World map's instructions are folded
// away and say "tap", and nothing is squeezed or cut off.
// Set SHOTS=<dir> to save screenshots. Not covered: a real iPhone's Safari.

test.use({ isMobile: true, hasTouch: true })

const SIZES = [
  { width: 320, height: 568 },
  { width: 375, height: 812 },
  { width: 393, height: 852 },
  { width: 844, height: 390 },
]
const GM = '#/campaign/demo-campaign-0001'
const PLAYER = '#/player/demo-player-campaign-0001'
const SHOTS = process.env.SHOTS

async function demo(page: Page) {
  await page.goto('/#/')
  await page.getByRole('button', { name: 'Try the live demo' }).click()
  await expect(page.locator('.demo-banner')).toBeVisible()
  // The sample campaigns are seeded after the reload; a route opened before that goes Home.
  await expect(page.getByText('The Hollow Crown').first()).toBeVisible()
}

async function go(page: Page, hash: string) {
  await page.evaluate((h) => (location.hash = h), hash)
  await page.reload()
  await expect(page.locator('.route-spinner')).toHaveCount(0)
  await page.waitForTimeout(700)
  expect(page.url()).toContain(hash)
}

const shot = async (page: Page, name: string) => {
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/${page.viewportSize()!.width}-${name}.png` })
}

/** Buttons and fields that reach past a side of the screen. */
const cutOff = (page: Page) =>
  page.evaluate(() => {
    const out = Array.from(document.querySelectorAll('button, input:not([type=hidden], [type=file]), select, textarea'))
      .filter((el) => el.getClientRects().length > 0 && !el.closest('.sidebar, .topbar, .demo-banner, .demo-ctl, .worldmap-canvas'))
      .filter((el) => {
        const b = el.getBoundingClientRect()
        return b.width > 0 && (b.left < -0.5 || b.right > window.innerWidth + 0.5)
      })
      .map((el) => (el.getAttribute('aria-label') ?? el.textContent ?? el.getAttribute('placeholder') ?? el.tagName).trim())
    if (document.documentElement.scrollWidth > window.innerWidth) out.push('the page scrolls sideways')
    return out
  })

/** Rows of an editor that put two fields side by side. */
const sharedLines = (page: Page) =>
  page.evaluate(() =>
    Array.from(document.querySelectorAll('.phone-lines .form-row, .entity-head'))
      .filter((row) => row.getClientRects().length > 0)
      .flatMap((row) => {
        const kids = Array.from(row.children).map((c) => c.getBoundingClientRect()).filter((b) => b.height > 0)
        return kids.some((b, i) => i > 0 && b.top < kids[i - 1].bottom - 0.5) ? [row.textContent!.slice(0, 60)] : []
      }),
  )

const widthOf = async (page: Page, selector: string) => (await page.locator(selector).first().boundingBox())!.width

/** A campaign outside the demo, which is read only, so the stat block editor opens. */
async function ownNpc(page: Page) {
  await page.goto('/#/')
  await expect(page.locator('.route-spinner')).toHaveCount(0)
  return page.evaluate(async () => {
    const repo = await import('/src/db/repo.ts')
    const c = await repo.createCampaign({ name: 'Phone test' })
    const n = await repo.createNPC(c.id, { name: 'Bram Tolliver', role: 'Innkeeper' })
    return `#/campaign/${c.id}/npcs?sel=${n.id}`
  })
}

for (const size of SIZES) {
  test.describe(`${size.width}x${size.height}`, () => {
    test.use({ viewport: size })

    test('the NPC, location and item editors put one field on each line', async ({ page }) => {
      await demo(page)
      for (const [route, name] of [['npcs', 'Bram Tolliver'], ['locations', 'The Gilded Stag']]) {
        await go(page, `${GM}/${route}`)
        await page.getByText(name).first().click()
        await expect(page.locator('.phone-lines')).toBeVisible()
        await shot(page, route)
        expect(await sharedLines(page), route).toEqual([])
        expect(await cutOff(page), route).toEqual([])
        // The name field has most of the line; the dice button shares it on an NPC.
        expect(await widthOf(page, '.phone-lines .field input.input'), route).toBeGreaterThan(200)
      }
    })

    test('the stat block editor puts one field on each line', async ({ page }) => {
      await page.goto(`/${await ownNpc(page)}`)
      await page.getByRole('button', { name: 'Build a stat block' }).click()
      await expect(page.locator('.sb-form')).toBeVisible()
      await shot(page, 'stat-block')
      expect(await sharedLines(page)).toEqual([])
      expect(await cutOff(page)).toEqual([])
      expect(await widthOf(page, '.sb-form .form-row input')).toBeGreaterThan(200)
    })

    test('Items shows a card for each item, with attunement on the item', async ({ page }) => {
      await demo(page)
      await go(page, `${GM}/items`)
      const card = page.locator('.items-table tbody tr', { hasText: "The Tidecaller's Signet" })
      await expect(card).toBeVisible()
      await expect(page.locator('.items-table thead')).toBeHidden()
      await expect(card.locator('.items-attune')).toBeHidden()
      await card.scrollIntoViewIfNeeded()
      for (const part of ['.items-name', '.items-type', '.items-rarity']) await expect(card.locator(part)).toBeInViewport({ ratio: 1 })
      await shot(page, 'items')
      expect(await cutOff(page)).toEqual([])
      await card.click()
      await expect(page.getByRole('checkbox', { name: 'Requires attunement' })).toBeChecked()
      await shot(page, 'item')
      expect(await sharedLines(page)).toEqual([])
      expect(await cutOff(page)).toEqual([])
    })

    test('the World map folds its instructions away and says tap', async ({ page }) => {
      await demo(page)
      await go(page, `${GM}/worldmap`)
      const help = page.locator('.wm-help')
      await expect(help.locator('p')).toBeHidden()
      await expect(page.getByRole('button', { name: 'Remove' })).toBeVisible()
      await shot(page, 'worldmap')
      expect(await cutOff(page)).toEqual([])
      expect((await help.locator('summary').boundingBox())!.height).toBeGreaterThanOrEqual(44)
      await help.locator('summary').click()
      await expect(help.locator('p')).toContainText('tap the map')
      await expect(page.locator('.worldmap-inspector')).toContainText('tap the map')
      await expect(page.locator('.worldmap-page')).not.toContainText('click')
    })

    test('the encounter builder gives the monster search room', async ({ page }) => {
      await demo(page)
      await go(page, '#/tools/encounters')
      const search = page.getByPlaceholder(/Search monsters/)
      await search.scrollIntoViewIfNeeded()
      await shot(page, 'encounters')
      expect((await search.boundingBox())!.width).toBeGreaterThan(250)
      expect(await cutOff(page)).toEqual([])
    })

    test('the character editor shows the whole token icon button', async ({ page }) => {
      await demo(page)
      await go(page, `${PLAYER}/characters`)
      await page.locator('.char-row').first().click()
      await page.getByRole('button', { name: /^Edit/ }).first().click()
      const change = page.locator('.token-icon-field').getByRole('button', { name: 'Change' })
      await change.scrollIntoViewIfNeeded()
      await expect(change).toBeInViewport({ ratio: 1 })
      await shot(page, 'character')
      expect(await sharedLines(page)).toEqual([])
      expect(await cutOff(page)).toEqual([])
    })
  })
}

test.describe('a computer', () => {
  test.use({ isMobile: false, hasTouch: false, viewport: { width: 1366, height: 768 } })

  test('keeps the table, the instructions and the columns', async ({ page }) => {
    await demo(page)
    await go(page, `${GM}/items`)
    await expect(page.locator('.items-table thead')).toBeVisible()
    await expect(page.locator('.items-attune').first()).toBeVisible()
    await go(page, `${GM}/worldmap`)
    await expect(page.locator('.wm-help')).toHaveCount(0)
    await expect(page.locator('.worldmap-page')).toContainText('click the map to drop a pin')
    await go(page, `${GM}/npcs`)
    await page.getByText('Bram Tolliver').first().click()
    expect((await sharedLines(page)).length).toBeGreaterThan(0)
    await go(page, '#/tools/encounters')
    const columns = await page.locator('.encounter-grid').evaluate((el) => getComputedStyle(el).gridTemplateColumns.split(' ').length)
    expect(columns).toBe(2)
  })
})
