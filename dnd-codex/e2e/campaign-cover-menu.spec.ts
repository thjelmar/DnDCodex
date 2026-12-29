import { test, expect } from './fixtures'
import type { Page } from '@playwright/test'

// T-165 / T-308: the GM Overview banner. Cover, layout, rename and settings are in one
// "Campaign options" (⋯) menu, so the cover stays visible.

async function createCampaign(page: Page): Promise<void> {
  await page.goto('/#/')
  await page.getByRole('button', { name: 'Start a campaign' }).click()
  await page.getByPlaceholder('Curse of the Shattered Crown').fill(`E2E Cover ${Date.now()}`)
  await page.getByRole('button', { name: 'Create', exact: true }).click()
  await expect(page).toHaveURL(/#\/campaign\/[^/]+/)
  await expect(page.locator('.ov-hero')).toBeVisible()
}

async function setCover(page: Page): Promise<void> {
  const png = await page.evaluate(() => {
    const c = document.createElement('canvas')
    c.width = 800
    c.height = 400
    const ctx = c.getContext('2d')!
    ctx.fillStyle = '#3b3560'
    ctx.fillRect(0, 0, 800, 400)
    return c.toDataURL('image/png').split(',')[1]
  })
  await page
    .locator('.ov-hero input[type=file]')
    .setInputFiles({ name: 'cover.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64') })
  await expect(page.locator('.ov-hero.has-cover')).toBeVisible()
}

const trigger = (page: Page) => page.getByRole('button', { name: 'Campaign options' })
const menu = (page: Page) => page.getByRole('menu', { name: 'Campaign options' })
const item = (page: Page, name: string) => menu(page).getByRole('menuitem', { name })

test.describe('campaign options menu (phone, 375px)', () => {
  test.use({ viewport: { width: 375, height: 812 } })

  test('cover add, change and remove all live in the menu', async ({ page }) => {
    await createCampaign(page)
    await expect(trigger(page)).toHaveAttribute('aria-haspopup', 'menu')
    await expect(trigger(page)).toHaveAttribute('aria-expanded', 'false')
    await trigger(page).click()
    await expect(trigger(page)).toHaveAttribute('aria-expanded', 'true')
    await expect(menu(page).getByRole('menuitem')).toHaveText(['Add cover', 'Edit layout', 'Rename campaign', 'Campaign settings'])
    await page.keyboard.press('Escape')
    await setCover(page)

    await trigger(page).click()
    await expect(item(page, 'Upload new cover')).toBeVisible()
    // Remove asks first; Cancel keeps the cover.
    await item(page, 'Remove cover').click()
    const confirm = page.getByRole('dialog', { name: 'Remove cover?' })
    await confirm.getByRole('button', { name: 'Cancel' }).click()
    await expect(page.locator('.ov-hero.has-cover')).toBeVisible()

    await trigger(page).click()
    await item(page, 'Remove cover').click()
    await page.getByRole('dialog', { name: 'Remove cover?' }).getByRole('button', { name: 'Remove cover' }).click()
    await expect(page.locator('.ov-hero.has-cover')).toHaveCount(0)
  })

  test('the menu works from the keyboard and returns focus on Escape and after a rename', async ({ page }) => {
    await createCampaign(page)
    await setCover(page)

    await trigger(page).focus()
    await page.keyboard.press('Enter')
    await expect(item(page, 'Upload new cover')).toBeFocused()
    await page.keyboard.press('ArrowDown')
    await expect(item(page, 'Remove cover')).toBeFocused()
    await page.keyboard.press('End')
    await expect(item(page, 'Campaign settings')).toBeFocused()
    await page.keyboard.press('ArrowDown')
    await expect(item(page, 'Upload new cover')).toBeFocused()
    await page.keyboard.press('Escape')
    await expect(menu(page)).toHaveCount(0)
    await expect(trigger(page)).toBeFocused()

    await page.keyboard.press('Space')
    await page.keyboard.press('End')
    await page.keyboard.press('ArrowUp')
    await expect(item(page, 'Rename campaign')).toBeFocused()
    await page.keyboard.press('Enter')
    const name = page.getByRole('textbox', { name: 'Campaign name' })
    await expect(name).toBeFocused()
    await name.fill('Renamed by keyboard')
    await page.keyboard.press('Enter')
    await expect(page.getByRole('heading', { level: 1, name: 'Renamed by keyboard' })).toBeVisible()
    await expect(trigger(page)).toBeFocused()

    await trigger(page).click()
    // A press outside closes it.
    await page.locator('.ov-hero').click({ position: { x: 10, y: 10 } })
    await expect(menu(page)).toHaveCount(0)
  })

  test('the whole menu is on screen, not clipped by the banner', async ({ page }) => {
    await createCampaign(page)
    await setCover(page)
    await trigger(page).click()
    for (const name of ['Upload new cover', 'Campaign settings']) {
      const b = (await item(page, name).boundingBox())!
      expect(b.x).toBeGreaterThanOrEqual(0)
      expect(b.x + b.width).toBeLessThanOrEqual(375)
      const hit = await page.evaluate(
        ([x, y]) => document.elementFromPoint(x, y)?.closest('[role="menuitem"]')?.textContent?.trim(),
        [b.x + b.width / 2, b.y + b.height / 2],
      )
      expect(hit).toBe(name)
    }
  })
})
