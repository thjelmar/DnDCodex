import { test, expect } from './fixtures'
import type { Page } from '@playwright/test'

// T-237: the Add object menu and a door's pop-up. T-238: the side panel stays as the DM left
// it when the map changes. Uses the demo campaign's door from the town to the tavern.

const BATTLEMAP = '/#/campaign/demo-campaign-0001/battlemap'
const RUN = '/#/run/demo-campaign-0001'
const DESKTOP = { width: 1440, height: 900 }
const PHONE = { width: 390, height: 844 }

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.addInitScript(() => sessionStorage.setItem('codex-demo', '1'))
})

async function openTown(page: Page) {
  await page.goto(BATTLEMAP)
  await page.locator('.battlemap-maps .list-row', { hasText: 'Caldemar' }).click()
  await expect(page.getByLabel('Battle map name')).toHaveValue(/Caldemar/)
}

const door = (page: Page) => page.locator('.tabletop-token', { has: page.locator('title', { hasText: /^Door/ }) })
const popup = (page: Page) => page.getByTestId('door-popup')
const inspector = (page: Page) => page.getByTestId('bm-inspector')
const inspectorButton = (page: Page) => page.getByRole('button', { name: 'Inspector', exact: true })
const tab = (page: Page, name: string) => inspector(page).getByRole('tab', { name, exact: true })
const mapName = (page: Page) => page.getByLabel('Battle map name')

/** The door trip in and out, by double-click and Leave. */
async function intoTavern(page: Page) {
  await door(page).dblclick()
  await expect(mapName(page)).toHaveValue(/Gilded Stag/)
}
async function backToTown(page: Page) {
  await page.getByTestId('door-leave').click()
  await expect(mapName(page)).toHaveValue(/Caldemar/)
}

test.describe('Add object menu', () => {
  test('scenery Door and Map door are named and grouped apart', async ({ page }) => {
    await page.setViewportSize(DESKTOP)
    await openTown(page)
    await page.getByRole('button', { name: 'Add object' }).click()
    const menu = page.locator('.bm-presets')
    await expect(menu.locator('.bm-presets-head')).toHaveText(['Scenery', 'Goes to another map'])
    await expect(menu.getByRole('menuitem', { name: 'Door', exact: true })).toHaveCount(1)
    await expect(menu.getByRole('menuitem', { name: /Map door/ })).toHaveCount(1)
  })
})

test.describe('door pop-up', () => {
  for (const [label, size] of [['desktop', DESKTOP], ['phone', PHONE]] as const) {
    test(`${label}: names the linked map and opens it, with no Add to combat`, async ({ page }) => {
      await page.setViewportSize(size)
      await openTown(page)
      await door(page).click()
      await expect(popup(page)).toContainText(/Gilded Stag/)
      await expect(page.getByRole('button', { name: 'Add to combat' })).toHaveCount(0)
      await page.getByTestId('door-popup-open').click()
      await expect(mapName(page)).toHaveValue(/Gilded Stag/)
      await expect(page.getByTestId('door-leave')).toBeVisible()
    })
  }

  test('an unlinked door offers a map to link, then opens it', async ({ page }) => {
    await page.setViewportSize(DESKTOP)
    await openTown(page)
    await door(page).click()
    await page.getByTestId('door-link').selectOption('')
    await expect(popup(page)).toContainText('isn’t linked')
    await expect(page.getByTestId('door-popup-open')).toHaveCount(0)
    await expect(page.getByTestId('door-open')).toHaveCount(0)
    await page.getByTestId('door-popup-link').selectOption({ index: 1 })
    await expect(page.getByTestId('door-popup-open')).toBeVisible()
    await expect(page.getByTestId('door-open')).toBeVisible()
  })

  test('a scenery Door keeps Add to combat', async ({ page }) => {
    await page.setViewportSize(DESKTOP)
    await openTown(page)
    await page.getByRole('button', { name: 'Add object' }).click()
    await page.locator('.bm-presets').getByRole('menuitem', { name: 'Door', exact: true }).click()
    await expect(page.locator('.tabletop-quickcombat').getByRole('button', { name: 'Add to combat' })).toBeVisible()
    await expect(popup(page)).toHaveCount(0)
  })

  test('Run mode: names the linked map, with no Add to combat', async ({ page }) => {
    await page.setViewportSize(DESKTOP)
    await page.goto(RUN)
    const switcher = page.getByRole('button', { name: 'Switch battle map' })
    await switcher.click()
    await page.getByRole('menuitemradio', { name: /Caldemar/ }).click()
    await door(page).click()
    await expect(popup(page)).toContainText(/Gilded Stag/)
    await expect(popup(page)).toContainText('Battle Map tab')
    await expect(page.getByRole('button', { name: 'Add to combat' })).toHaveCount(0)
  })
})

test.describe('side panel stays as it was', () => {
  test('docked: the tab, then closed, through a door and the switcher', async ({ page }) => {
    await page.setViewportSize(DESKTOP)
    await openTown(page)
    await tab(page, 'Grid').click()
    await intoTavern(page)
    await expect(tab(page, 'Grid')).toHaveAttribute('aria-selected', 'true')

    await inspectorButton(page).click()
    await expect(inspector(page)).toHaveCount(0)
    await backToTown(page)
    await expect(inspector(page)).toHaveCount(0)

    await page.getByRole('button', { name: 'Switch battle map' }).click()
    await page.getByRole('menuitemradio', { checked: false }).first().click()
    await expect(mapName(page)).not.toHaveValue(/Caldemar/)
    await expect(inspector(page)).toHaveCount(0)
  })

  test('full screen: the drawer and its tab stay as left, through a door and back', async ({ page }) => {
    await page.setViewportSize(DESKTOP)
    await openTown(page)
    await page.getByTestId('map-fullscreen').click()
    // Closed stays closed going in; open (on another tab) stays open coming back.
    await intoTavern(page)
    await expect(inspector(page)).toHaveCount(0)
    await inspectorButton(page).click()
    await tab(page, 'Map').click()
    await backToTown(page)
    await expect(inspector(page)).toBeVisible()
    await expect(tab(page, 'Map')).toHaveAttribute('aria-selected', 'true')
  })

  test('phone: a closed drawer stays closed, an open one stays open', async ({ page }) => {
    await page.setViewportSize(PHONE)
    await openTown(page)
    await intoTavern(page)
    await expect(inspector(page)).toHaveCount(0)

    await inspectorButton(page).click()
    await tab(page, 'Grid').click()
    await page.getByRole('button', { name: 'More actions' }).click()
    await page.getByRole('menuitemradio', { name: /Caldemar/ }).click()
    await expect(inspector(page)).toBeVisible()
    await expect(tab(page, 'Grid')).toHaveAttribute('aria-selected', 'true')
  })

  test('Run mode: a closed panel stays closed when the map changes', async ({ page }) => {
    await page.setViewportSize(DESKTOP)
    await page.goto(RUN)
    const panel = page.getByRole('complementary', { name: 'Run panel' })
    await expect(panel).toBeVisible()
    await page.keyboard.press('i')
    await expect(panel).toHaveCount(0)
    const switcher = page.getByRole('button', { name: 'Switch battle map' })
    const before = (await switcher.textContent()) ?? ''
    await switcher.click()
    await page.getByRole('menuitemradio', { checked: false }).first().click()
    await expect(switcher).not.toHaveText(before)
    await expect(panel).toHaveCount(0)
  })
})
