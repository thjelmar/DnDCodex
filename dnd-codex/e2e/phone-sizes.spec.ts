import { test, expect } from './fixtures'
import type { Page } from '@playwright/test'

// Phone revamp stage 2 (T-286): on a phone, buttons, tabs, filter pills, color dots and check boxes
// are 44px or more, no text is under 12px, and the battle map menus, hints and Edit walls box fit.
// Demo data only. The side menu and top bar are stage 1 (phone-menu.spec.ts).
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

// A reload per screen: a lazy route otherwise keeps the last screen up while it loads.
async function go(page: Page, hash: string) {
  await page.evaluate((h) => (location.hash = h), hash)
  await page.reload()
  await expect(page.locator('.demo-banner')).toBeVisible()
  await expect(page.locator('.route-spinner')).toHaveCount(0)
  await page.waitForTimeout(700)
  expect(page.url()).toContain(hash)
}

/** Every tap target under 44px and every line of text under 12px now on screen. */
function problems(page: Page, where: string) {
  return page.evaluate((where) => {
    const out: string[] = []
    const short = window.innerHeight <= 600
    const narrow = window.innerWidth <= 320
    const shown = (el: Element) =>
      el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden' &&
      // Stage 1's bar and menu, and the demo's own chrome, are tested elsewhere.
      !el.closest('.sidebar, .topbar, .demo-banner, .demo-ctl')
    const name = (el: Element) => `${el.tagName.toLowerCase()}.${el.getAttribute('class') ?? ''} "${((el.getAttribute('aria-label') ?? el.textContent ?? '').trim() || (el.getAttribute('placeholder') ?? el.getAttribute('type') ?? el.parentElement!.className)).slice(0, 30)}"`

    const targets = 'button, [role=tab], select, input:not([type=hidden], [type=file], [type=range], [type=checkbox], [type=radio]), .subtabs a, .subpills a, a.btn, a.tag-label, label:has(> input[type=checkbox]), label:has(> input[type=radio])'
    for (const el of Array.from(document.querySelectorAll(targets))) {
      if (!shown(el)) continue
      // Pins sit on a spot of the world map (stage 5); a link inside a sentence stays a link.
      if (el.matches('.worldmap-pin, .bm-link, .swatch-custom input')) continue
      // The encounter builder squeezes its monster search; stage 5 (T-289) lays it out again.
      if (el.matches('input[placeholder^="Search monsters"]')) continue
      // The NPC editor crushes its fields; stage 5 (T-289) puts one on each line.
      if (where === 'npc' && el.matches('input.input')) continue
      // A short screen's battle map tool column is rearranged in stage 3 (T-287).
      if (short && el.matches('.bm-tool')) continue
      // At 320px the map name has no room; stage 3 merges Edit and Preview to give it more.
      if (narrow && el.matches('.bm-name')) continue
      const b = el.getBoundingClientRect()
      if (b.width < 1) continue
      if (b.width < 43.5 || b.height < 43.5) out.push(`${where}: small target ${name(el)} ${Math.round(b.width)}x${Math.round(b.height)}`)
    }
    for (const el of Array.from(document.body.querySelectorAll('*'))) {
      if (el.tagName === 'OPTION' || el.namespaceURI?.includes('svg') || !shown(el)) continue
      if (!Array.from(el.childNodes).some((n) => n.nodeType === 3 && n.textContent!.trim())) continue
      const size = parseFloat(getComputedStyle(el).fontSize)
      // Size 0 hides a label that the icon replaces.
      if (size > 0 && size < 12) out.push(`${where}: small text ${name(el)} ${size}`)
    }
    if (document.documentElement.scrollWidth > window.innerWidth) out.push(`${where}: the page scrolls sideways`)
    return Array.from(new Set(out))
  }, where)
}

async function check(page: Page, size: { width: number }, where: string, out: string[]) {
  // A pop-up grows in; measure it at full size.
  await page.evaluate(() => Promise.all(document.getAnimations().filter((a) => a.effect?.getTiming().iterations !== Infinity).map((a) => a.finished.catch(() => {}))))
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/${size.width}-${where.replace(/[^a-z0-9]+/gi, '-')}.png` })
  out.push(...(await problems(page, where)))
}

for (const size of SIZES) {
  test.describe(`${size.width}x${size.height}`, () => {
    test.use({ viewport: size })

    test('player screens', async ({ page }) => {
      test.setTimeout(120000)
      await demo(page)
      const out: string[] = []
      for (const r of ['', '/characters', '/story', '/session', '/handouts', '/gallery', '/worldmap', '/loot']) {
        await go(page, PLAYER + r)
        await check(page, size, `player${r}`, out)
      }
      expect(out).toEqual([])
    })

    test('Run mode, Game Master screens and tools', async ({ page }) => {
      test.setTimeout(240000)
      await demo(page)
      const out: string[] = []
      await go(page, '#/run/demo-campaign-0001')
      await check(page, size, 'run', out)
      for (const r of ['', '/sessions', '/timeline', '/npcs', '/families', '/locations', '/items', '/tables', '/map', '/worldmap', '/battlemap', '/gallery', '/handouts', '/tags', '/notes', '/players', '/loot']) {
        await go(page, GM + r)
        await check(page, size, `gm${r}`, out)
      }
      for (const r of ['#/', '#/tools/encounters', '#/tools/generators', '#/tools/combat', '#/tools/mymaps', '#/characters', '#/backup', '#/changelog', '#/roadmap']) {
        await go(page, r)
        await check(page, size, r, out)
      }
      expect(out).toEqual([])
    })
  })
}

/** Opens the side menu and presses one of its buttons. */
async function fromMenu(page: Page, name: string | RegExp) {
  await page.getByRole('button', { name: 'Open menu' }).click()
  await page.locator('.sidebar').getByRole('button', { name }).first().click()
  await page.waitForTimeout(400)
}

/** Every part of the element is on the screen. */
async function onScreen(page: Page, selector: string) {
  const b = (await page.locator(selector).first().boundingBox())!
  const v = page.viewportSize()!
  expect(b.x, `${selector} left`).toBeGreaterThanOrEqual(0)
  expect(b.y, `${selector} top`).toBeGreaterThanOrEqual(0)
  expect(b.x + b.width, `${selector} right`).toBeLessThanOrEqual(v.width + 0.5)
  expect(b.y + b.height, `${selector} bottom`).toBeLessThanOrEqual(v.height + 0.5)
}

for (const size of SIZES) {
  test.describe(`${size.width}x${size.height}`, () => {
    test.use({ viewport: size })

    test('pop-ups', async ({ page }) => {
      await demo(page)
      await go(page, GM)
      const out: string[] = []
      await fromMenu(page, /Preferences/)
      await check(page, size, 'preferences', out)
      await page.getByRole('button', { name: 'Done', exact: true }).click()
      await page.getByRole('button', { name: /^Search/ }).first().click()
      await expect(page.locator('.search-keys')).toBeHidden()
      await check(page, size, 'search', out)
      await page.keyboard.press('Escape')
      await go(page, '#/roadmap')
      await page.locator('.page-header').getByRole('button', { name: 'Report something' }).click()
      await check(page, size, 'report', out)
      expect(out).toEqual([])
    })

    test('the battle map menus, hints and Edit walls box fit', async ({ page }) => {
      await demo(page)
      await go(page, `${GM}/battlemap`)
      await page.getByText('Caldemar — Market Street').click()
      await expect(page.locator('.bm-studio')).toBeVisible()
      await page.waitForTimeout(500)
      const out: string[] = []
      await check(page, size, 'board', out)

      // Hints keep clear of the zoom buttons and each other.
      const boxes = await page.evaluate(() =>
        Array.from(document.querySelectorAll('.bm-hint, .bm-banner, .bm-install, .bm-turns, .bm-map .tabletop-zoom'))
          .filter((e) => e.getClientRects().length > 0)
          .map((e) => ({ name: e.className, r: e.getBoundingClientRect().toJSON() as DOMRect })),
      )
      for (const a of boxes)
        for (const b of boxes)
          if (a !== b && a.r.left < b.r.right - 0.5 && b.r.left < a.r.right - 0.5 && a.r.top < b.r.bottom - 0.5 && b.r.top < a.r.bottom - 0.5)
            out.push(`${a.name} covers ${b.name}`)

      for (const menu of ['Add token', 'Add object', 'More actions']) {
        await page.getByRole('button', { name: menu, exact: true }).click()
        await onScreen(page, '.bm-menu-panel')
        await check(page, size, `menu ${menu}`, out)
        // The last entry can be scrolled to and is inside the screen.
        const last = page.locator('.bm-menu-panel button').last()
        await last.scrollIntoViewIfNeeded()
        await expect(last).toBeInViewport({ ratio: 1 })
        await page.keyboard.press('Escape')
        await expect(page.locator('.bm-menu-panel')).toHaveCount(0)
      }

      await page.getByRole('button', { name: 'More actions', exact: true }).click()
      await page.getByTestId('walls-edit-menu').click()
      const done = page.getByTestId('we-done')
      await done.scrollIntoViewIfNeeded()
      await expect(done).toBeInViewport({ ratio: 1 })
      const inside = await done.evaluate((el) => {
        const box = el.closest('.battlemap-fogbar, .bm-flyout')!.getBoundingClientRect()
        const b = el.getBoundingClientRect()
        return b.left >= box.left && b.right <= box.right + 0.5 && b.top >= box.top && b.bottom <= box.bottom + 0.5
      })
      expect(inside, 'Done stays inside the Edit walls box').toBe(true)
      await check(page, size, 'edit walls', out)
      expect(out).toEqual([])
    })
  })
}

test.describe('a computer', () => {
  test.use({ isMobile: false, hasTouch: false, viewport: { width: 1366, height: 768 } })
  test('keeps the small arrows and sizes', async ({ page }) => {
    await demo(page)
    await go(page, `${PLAYER}/loot`)
    const step = (await page.locator('.numfield-step').first().boundingBox())!
    expect(step.width).toBeLessThan(20)
    await expect(page.locator('.numfield-sign').first()).toBeHidden()
    await go(page, `${GM}/sessions`)
    expect((await page.locator('.subtabs a').first().boundingBox())!.height).toBeLessThan(44)
  })
})

for (const size of SIZES) {
  test.describe(`${size.width}x${size.height}`, () => {
    test.use({ viewport: size })

    test('views a tap deeper: combat rows, sheet, NPC, session tabs, map tools', async ({ page }) => {
      test.setTimeout(120000)
      await demo(page)
      const out: string[] = []

      await go(page, '#/run/demo-campaign-0001')
      await page.locator('.run-center-switch button', { hasText: 'Battle Map' }).click()
      await expect(page.locator('.bm-studio')).toBeVisible()
      await check(page, size, 'run battle map', out)

      await go(page, '#/tools/combat')
      const form = page.locator('.combat-addform')
      await form.getByPlaceholder('Name').fill('Goblin')
      await form.getByRole('button', { name: 'Add' }).click()
      await check(page, size, 'combat rows', out)

      await go(page, `${PLAYER}/characters`)
      await page.locator('.char-row').first().click()
      await check(page, size, 'sheet', out)
      const edit = page.getByRole('button', { name: /^Edit/ }).first()
      if (await edit.isVisible()) {
        await edit.click()
        await check(page, size, 'sheet editor', out)
      }

      await go(page, `${GM}/npcs`)
      await page.getByText('Bram Tolliver').first().click()
      await check(page, size, 'npc', out)

      await go(page, `${PLAYER}/session`)
      for (const tab of ['Dice', 'Me', 'Notes', 'Handouts']) {
        await page.getByRole('tab', { name: new RegExp(tab) }).click()
        await check(page, size, `session ${tab}`, out)
      }

      await go(page, `${GM}/battlemap`)
      await page.getByText('Caldemar — Market Street').click()
      await expect(page.locator('.bm-studio')).toBeVisible()
      for (const tool of ['Fog of war', 'Area templates', 'Draw on the map']) {
        await page.getByRole('button', { name: tool }).click()
        await check(page, size, tool, out)
        await page.getByRole('button', { name: tool }).click()
      }
      await page.locator('.bm-top button', { hasText: 'Panel' }).click()
      await check(page, size, 'panel', out)
      expect(out).toEqual([])
    })
  })
}
