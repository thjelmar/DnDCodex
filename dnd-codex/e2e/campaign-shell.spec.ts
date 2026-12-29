import { test, expect } from './fixtures'
import type { Page } from '@playwright/test'

// The campaign shell: the side menu's places and their subtabs (T-269), the breadcrumb
// header, and the Overview at phone width. Local-first, signed out, no backend.

// The first visit to a code-split page waits for the dev server to compile it,
// for every parallel worker at once. On the Windows PC that can pass 5 seconds.
const FIRST_LOAD = 20_000

async function createCampaign(page: Page): Promise<string> {
  await page.goto('/#/')
  await page.getByRole('button', { name: 'Start a campaign' }).click()
  await page.getByPlaceholder('Curse of the Shattered Crown').fill(`E2E Shell ${Date.now()}`)
  await page.getByRole('button', { name: 'Create', exact: true }).click()
  await expect(page).toHaveURL(/#\/campaign\/[^/]+/)
  // The URL changes before the code-split Overview arrives; wait for the page (T-171).
  await expect(page.locator('.ov-hero')).toBeVisible({ timeout: FIRST_LOAD })
  return new URL(page.url()).hash.split('/')[2]
}

const menu = (page: Page) => page.getByRole('navigation', { name: 'Menu' })

test.describe('campaign menu (desktop)', { tag: '@not-phone' }, () => {
  test('the five places open their pages, with a subtab each, and the old Map is Connections', async ({ page }) => {
    const id = await createCampaign(page)
    for (const [place, url, tabs] of [
      ['Sessions', 'sessions', ['Sessions', 'Timeline', 'Tables']],
      ['Maps', 'worldmap', ['World Map', 'Battle Map']],
      ['World', 'notes', ['World notes', 'NPCs', 'Locations', 'Items', 'Connections', 'Manage tags']],
      ['Players', 'players', ['Joined', 'Handouts', 'Gallery', 'Loot']],
    ] as const) {
      await menu(page).getByRole('link', { name: place, exact: true }).click()
      await expect(page).toHaveURL(new RegExp(`/campaign/${id}/${url}$`))
      await expect(page.getByRole('navigation', { name: `${place} pages` }).getByRole('link')).toHaveText([...tabs], { timeout: FIRST_LOAD })
      await expect(menu(page).getByRole('link', { name: place, exact: true })).toHaveAttribute('aria-current', 'page')
    }
    await expect(page.getByRole('heading', { name: 'Joined players' })).toBeVisible()
  })

  test('old addresses still open their pages, with the right place marked', async ({ page }) => {
    const id = await createCampaign(page)
    for (const [sub, place, name] of [
      ['map', 'World', 'Connections'],
      ['families', 'World', 'Families'],
      ['races', 'World', 'Races'],
      ['tags', 'World', 'Tags'],
      ['timeline', 'Sessions', 'Timeline'],
      ['loot', 'Players', 'Loot'],
    ] as const) {
      await page.goto(`/#/campaign/${id}/${sub}`)
      await expect(page.locator('.camp-crumb-page')).toHaveText(name, { timeout: FIRST_LOAD })
      await expect(menu(page).getByRole('link', { name: place, exact: true })).toHaveAttribute('aria-current', 'page')
    }
    // Families and Races sit inside NPCs.
    await page.goto(`/#/campaign/${id}/npcs`)
    const pills = page.getByRole('navigation', { name: 'People pages' })
    await pills.getByRole('link', { name: 'Races' }).click()
    await expect(page).toHaveURL(/\/races$/)
    await expect(page.getByRole('navigation', { name: 'World pages' }).getByRole('link', { name: 'NPCs' })).toHaveAttribute('aria-current', 'page')
    // The list of all campaigns is Home now, and ?new=1 still opens the dialog.
    await page.goto('/#/campaigns?new=1')
    await expect(page.getByRole('dialog', { name: 'New campaign' })).toBeVisible()
  })

  test('collapsed, the menu is an icon strip that still reaches the pages, and stays collapsed', async ({ page }) => {
    const id = await createCampaign(page)
    await menu(page).getByRole('button', { name: 'Collapse menu' }).click()
    expect((await menu(page).boundingBox())!.width).toBeLessThan(100)
    await menu(page).getByRole('link', { name: 'World', exact: true }).click()
    await expect(page).toHaveURL(new RegExp(`/campaign/${id}/notes$`))
    await page.reload()
    await menu(page).getByRole('button', { name: /Switch campaign$/ }).click()
    await expect(page.getByRole('dialog', { name: 'Switch campaign' })).toBeVisible()
    await page.keyboard.press('Escape')
    await menu(page).getByRole('button', { name: 'Open the menu' }).click()
    expect((await menu(page).boundingBox())!.width).toBe(220)
  })

  test('fits a 1366x768 laptop without scrolling, open and collapsed', async ({ page }) => {
    await page.setViewportSize({ width: 1366, height: 768 })
    await createCampaign(page)
    const overflow = () => menu(page).evaluate((el) => el.scrollHeight - el.clientHeight)
    expect(await overflow()).toBeLessThanOrEqual(0)
    await menu(page).getByRole('button', { name: 'Collapse menu' }).click()
    expect(await overflow()).toBeLessThanOrEqual(0)
  })

  test('the breadcrumb names the page and your role, and the logo goes home', async ({ page }) => {
    const id = await createCampaign(page)
    await page.goto(`/#/campaign/${id}/npcs`)
    const crumb = page.getByRole('navigation', { name: 'Breadcrumb' })
    await expect(crumb).toContainText('NPCs', { timeout: FIRST_LOAD })
    await expect(crumb).toContainText('You run it')
    // The crumb carries the menu's name for the place (T-308).
    await expect(crumb.locator('.camp-crumb-place')).toHaveText('World')
    await menu(page).getByRole('link', { name: /go to Home/ }).click()
    await expect(page).toHaveURL(/#\/$/)
  })

  test('light theme keeps the menu and Overview readable', async ({ page }) => {
    await createCampaign(page)
    await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'light'))
    const head = page.locator('.camp-name')
    await expect(head).toBeVisible()
    const [fg, bg] = await head.evaluate((el) => [
      getComputedStyle(el).color,
      getComputedStyle(document.body).backgroundColor,
    ])
    expect(fg).not.toBe(bg)
    await expect(page.locator('.ov-hero h1')).toBeVisible()
  })
})

test.describe('campaign menu (phone drawer)', () => {
  test.use({ viewport: { width: 375, height: 812 }, hasTouch: true })

  test('the drawer fits without scrolling and closes on navigation', async ({ page }) => {
    await createCampaign(page)
    await page.getByRole('button', { name: 'Open menu' }).click()
    const drawer = page.locator('.sidebar')
    expect(await drawer.evaluate((el) => el.scrollHeight - el.clientHeight)).toBeLessThanOrEqual(0)
    await drawer.getByRole('link', { name: 'World', exact: true }).click()
    await expect(page).toHaveURL(/\/notes$/)
    // The drawer closes after a link tap.
    await expect(page.getByRole('button', { name: 'Open menu' })).toBeVisible()
  })

  test('a page that finishes loading after the drawer opens leaves it open', async ({ page }) => {
    // React Router runs each navigation as a transition: the URL changes at once,
    // but the new route commits only after its code-split page loads. A drawer
    // opened in that gap used to snap shut when the page arrived (T-171).
    await createCampaign(page)
    let release!: () => void
    const held = new Promise<void>((r) => (release = r))
    let requested!: () => void
    const seen = new Promise<void>((r) => (requested = r))
    await page.route(/\/src\/pages\/CreditsPage\.tsx/, async (route) => {
      requested()
      await held
      await route.continue()
    })
    await page.evaluate(() => (window.location.hash = '#/credits'))
    await seen
    await page.getByRole('button', { name: 'Open menu' }).click()
    await expect(page.getByRole('button', { name: 'Close menu' })).toBeVisible()
    release()
    await expect(page.getByRole('heading', { name: 'Credits', level: 1 })).toBeVisible({ timeout: FIRST_LOAD })
    await expect(page.getByRole('button', { name: 'Close menu' })).toBeVisible()
  })

  test('Overview does not scroll sideways at 375px', async ({ page }) => {
    await createCampaign(page)
    await expect(page.locator('.ov-hero')).toBeVisible()
    await expect(page.locator('.ov-hubcard')).toHaveCount(4)
    const overflow = await page.evaluate(() => {
      const main = document.querySelector('.main') as HTMLElement
      return main.scrollWidth - main.clientWidth
    })
    expect(overflow).toBeLessThanOrEqual(0)
  })
})
