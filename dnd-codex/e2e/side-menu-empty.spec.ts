import { test, expect } from './fixtures'
import type { Page } from '@playwright/test'

// T-275: with no campaigns at all, the side menu has nothing to switch to. The campaign part
// stays out of it, and the tools that belong to no campaign stay in.

declare global {
  interface Window {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    __load: (path: string) => Promise<any>
  }
}

async function openEmpty(page: Page, collapsed: boolean): Promise<void> {
  await page.addInitScript((c) => {
    window.__load = (p: string) => import(/* @vite-ignore */ p)
    if (c) localStorage.setItem('codex.sidebar.collapsed', '1')
  }, collapsed)
  await page.goto('/#/')
  await expect(page.getByRole('button', { name: 'Start a campaign' })).toBeVisible()
}

const menu = (page: Page) => page.getByRole('navigation', { name: 'Menu' })

test.use({ viewport: { width: 1366, height: 768 } })

test('no campaigns: the expanded menu has no Switch campaign, and keeps the other tools', async ({ page }) => {
  await openEmpty(page, false)
  const nav = menu(page)
  await expect(nav.getByRole('link', { name: 'My characters' })).toBeVisible()
  await expect(nav.getByRole('link', { name: 'Tools' })).toBeVisible()
  await expect(nav.getByRole('button', { name: 'Dice roller' })).toBeVisible()
  await expect(nav.getByRole('link', { name: 'Daily Duel' })).toBeVisible()
  await expect(nav.getByRole('link', { name: 'Back up' })).toBeVisible()
  await expect(nav.getByRole('button', { name: /Switch campaign/ })).toHaveCount(0)
  await expect(nav.locator('.camp-menu')).toHaveCount(0)
  await expect(page.locator('[data-testid^="pinned-"], [data-testid="current-campaign"]')).toHaveCount(0)
  // The menu still fits without scrolling.
  expect(await nav.evaluate((el) => el.scrollHeight - el.clientHeight)).toBeLessThanOrEqual(0)
})

test('no campaigns: the collapsed strip has no campaign tile, and keeps the other tools', async ({ page }) => {
  await openEmpty(page, true)
  const nav = menu(page)
  await expect(nav).toHaveClass(/strip/)
  await expect(nav.getByRole('button', { name: 'Open the menu' })).toBeVisible()
  await expect(nav.getByRole('link', { name: 'My characters' })).toBeVisible()
  await expect(nav.getByRole('button', { name: 'Dice roller' })).toBeVisible()
  await expect(nav.locator('.camp-tile')).toHaveCount(0)
  await expect(nav.getByRole('button', { name: /Switch campaign/ })).toHaveCount(0)
})

test('the Switch campaign button comes back with the first campaign, then goes with the last', async ({ page }) => {
  await openEmpty(page, false)
  const nav = menu(page)
  await page.evaluate(async () => {
    const repo = await window.__load('/src/db/repo.ts')
    await repo.createCampaign({ name: 'Alpha Keep' })
  })
  await expect(nav.getByRole('button', { name: 'Switch campaign' })).toBeVisible()
  await page.evaluate(async () => {
    const { db } = await window.__load('/src/db/db.ts')
    await db.campaigns.clear()
  })
  await expect(nav.getByRole('button', { name: 'Switch campaign' })).toHaveCount(0)
})

// T-276: archived campaigns don't count. Home still lists them.
async function seedArchived(page: Page, withActive: boolean): Promise<void> {
  await page.evaluate(async (active) => {
    const repo = await window.__load('/src/db/repo.ts')
    const old = await repo.createCampaign({ name: 'Old Keep' })
    await repo.updateCampaign(old.id, { archived: true })
    if (active) await repo.createCampaign({ name: 'Fresh Vale' })
  }, withActive)
}

for (const collapsed of [false, true]) {
  test(`only archived campaigns: no Switch campaign or tile (${collapsed ? 'strip' : 'expanded'}), and Home still lists them`, async ({ page }) => {
    await openEmpty(page, collapsed)
    await seedArchived(page, false)
    const nav = menu(page)
    await expect(page.getByRole('heading', { name: 'Old Keep' })).toBeVisible() // on Home, under Archived
    await expect(nav.getByRole('button', { name: /Switch campaign/ })).toHaveCount(0)
    await expect(nav.locator('.camp-tile')).toHaveCount(0)
    await expect(nav.locator('.camp-menu')).toHaveCount(0)
    await expect(nav.getByRole('button', { name: 'Dice roller' })).toBeVisible()
    await expect(nav.getByRole('link', { name: 'My characters' })).toBeVisible()
  })
}

test('an archived campaign and an active one: the switch list leaves the archived one out', async ({ page }) => {
  await openEmpty(page, false)
  await seedArchived(page, true)
  const nav = menu(page)
  await nav.getByRole('button', { name: 'Switch campaign' }).click()
  const dialog = page.getByRole('dialog', { name: 'Switch campaign' })
  await expect(dialog.getByText('Fresh Vale')).toBeVisible()
  await expect(dialog.getByText('Old Keep')).toHaveCount(0)
})
