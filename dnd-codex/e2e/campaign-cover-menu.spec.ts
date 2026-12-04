import { test, expect } from './fixtures'
import type { Page } from '@playwright/test'

// T-165: the GM Overview cover. "Remove" moved into a "Change cover" menu, and the
// actions are one compact row (icon-only on a phone) so the cover stays visible.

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

const trigger = (page: Page) => page.getByRole('button', { name: 'Change cover' })
const menu = (page: Page) => page.getByRole('menu', { name: 'Cover' })

test.describe('campaign cover menu (phone, 375px)', () => {
  test.use({ viewport: { width: 375, height: 812 } })

  test('Remove is inside the Change cover menu, and Remove cover works', async ({ page }) => {
    await createCampaign(page)
    await expect(page.getByRole('button', { name: 'Add cover' })).toBeVisible()
    await setCover(page)

    // No separate Remove button any more.
    await expect(page.getByRole('button', { name: /^Remove/ })).toHaveCount(0)
    await expect(trigger(page)).toHaveAttribute('aria-haspopup', 'menu')
    await expect(trigger(page)).toHaveAttribute('aria-expanded', 'false')

    await trigger(page).click()
    await expect(trigger(page)).toHaveAttribute('aria-expanded', 'true')
    await expect(menu(page).getByRole('menuitem', { name: 'Upload new cover' })).toBeVisible()
    await expect(menu(page).getByRole('menuitem', { name: 'Remove cover' })).toBeVisible()

    // Remove asks first; Cancel keeps the cover.
    await menu(page).getByRole('menuitem', { name: 'Remove cover' }).click()
    const confirm = page.getByRole('dialog', { name: 'Remove cover?' })
    await confirm.getByRole('button', { name: 'Cancel' }).click()
    await expect(page.locator('.ov-hero.has-cover')).toBeVisible()

    await trigger(page).click()
    await menu(page).getByRole('menuitem', { name: 'Remove cover' }).click()
    await page.getByRole('dialog', { name: 'Remove cover?' }).getByRole('button', { name: 'Remove cover' }).click()
    await expect(page.locator('.ov-hero.has-cover')).toHaveCount(0)
    await expect(page.getByRole('button', { name: 'Add cover' })).toBeVisible()
  })

  test('the menu works from the keyboard and returns focus on Escape', async ({ page }) => {
    await createCampaign(page)
    await setCover(page)

    await trigger(page).focus()
    await page.keyboard.press('Enter')
    const upload = menu(page).getByRole('menuitem', { name: 'Upload new cover' })
    const remove = menu(page).getByRole('menuitem', { name: 'Remove cover' })
    await expect(upload).toBeFocused()
    await page.keyboard.press('ArrowDown')
    await expect(remove).toBeFocused()
    await page.keyboard.press('ArrowDown')
    await expect(upload).toBeFocused()
    await page.keyboard.press('Escape')
    await expect(menu(page)).toHaveCount(0)
    await expect(trigger(page)).toBeFocused()

    await page.keyboard.press('Space')
    await expect(upload).toBeFocused()
    // A press outside closes it.
    await page.locator('.ov-hero-summary, .ov-hero h1').first().click()
    await expect(menu(page)).toHaveCount(0)
  })

  test('the actions are one compact icon row and the rename pencil sits beside the title', async ({ page }) => {
    await createCampaign(page)
    await setCover(page)
    const names = ['Change cover', 'Edit layout', 'Campaign settings']
    const boxes = await Promise.all(names.map((name) => page.getByRole('button', { name }).boundingBox()))
    const hero = (await page.locator('.ov-hero').boundingBox())!
    for (const b of boxes) {
      // One row, icon-only (about 34px square).
      expect(Math.abs(b!.y - boxes[0]!.y)).toBeLessThanOrEqual(1)
      expect(b!.width).toBeLessThanOrEqual(40)
    }
    // The row takes well under half the banner's width.
    const row = (await page.locator('.ov-hero-actions').boundingBox())!
    expect(row.width).toBeLessThan(hero.width / 2)
    // Each button still has a tooltip.
    for (const name of names) {
      await expect(page.getByRole('button', { name })).toHaveAttribute('title', name)
    }

    const h1 = (await page.getByRole('heading', { level: 1 }).boundingBox())!
    const pencil = (await page.getByRole('button', { name: 'Rename campaign' }).boundingBox())!
    // Inline: the pencil's vertical center is within the title line, to its right.
    expect(pencil.x).toBeGreaterThanOrEqual(h1.x + h1.width - 1)
    expect(pencil.y + pencil.height / 2).toBeGreaterThan(h1.y)
    expect(pencil.y + pencil.height / 2).toBeLessThan(h1.y + h1.height)
  })
})
