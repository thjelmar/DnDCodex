import { test, expect } from './fixtures'
import type { Page } from '@playwright/test'

// Player characters (T-138): a Characters tab laid out like the NPC page, with a portrait that
// goes through the crop dialog, an active character the live Me tab follows, and a notebook
// filter row that stays on one line on a phone. Uses the demo player (its own records work).

test.describe.configure({ timeout: 90000 })

const DEMO = 'demo-player-campaign-0001'
// A 16x16 solid-colour PNG.
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAIAAACQkWg2AAAAFklEQVR4nGOosXpLEmIY1TCqYfhqAABPn6MQ22dJ/wAAAABJRU5ErkJggg==',
  'base64',
)

async function enterDemoPlayer(page: Page) {
  await page.goto('/#/')
  await page.getByRole('button', { name: 'Try the live demo' }).click()
  await expect(page.locator('.demo-banner')).toBeVisible()
  await page.getByTestId('demo-player-entry').click()
  await expect(page).toHaveURL(new RegExp(`#/player/${DEMO}/session`))
}

test('Characters tab: list, star, portrait through the crop dialog, and the Me tab follows the active one', async ({ page, supabaseRequests }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await enterDemoPlayer(page)
  await page.goto(`/#/player/${DEMO}/characters`)

  // The demo character is the first row, and the active one.
  const rows = page.getByTestId('char-row')
  await expect(rows).toHaveCount(1)
  await expect(rows.first()).toContainText('Thalia')
  await expect(rows.first().getByTestId('char-star')).toHaveAttribute('aria-pressed', 'true')

  // Open it: editor with name, token icon and the sheet.
  await rows.first().click()
  await expect(page.getByTestId('char-editor')).toBeVisible()
  await expect(page.getByTestId('char-active-badge')).toBeVisible()
  await expect(page.getByLabel('Character name')).toHaveValue('Thalia')
  await expect(page.getByTestId('token-icon-preview')).toBeVisible()

  // Portrait: upload, crop, save. The row and the token swatch wear it.
  await page.locator('.entity-image input[type=file]').setInputFiles({ name: 'thalia.png', mimeType: 'image/png', buffer: PNG })
  await expect(page.getByTestId('crop-frame')).toBeVisible()
  await page.getByRole('dialog').getByRole('button', { name: 'Save', exact: true }).click()
  await expect(page.locator('img.entity-image-img')).toBeVisible()
  await expect(page.getByTestId('token-icon-portrait')).toBeVisible()
  await expect(rows.first().locator('.char-avatar img')).toBeVisible()

  // The live session: this player's own token wears the portrait on their own screen.
  await page.goto(`/#/player/${DEMO}/session`)
  await expect(page.locator('.session-vtt')).toBeVisible()
  await expect(page.locator('.tabletop-token', { hasText: 'Thalia' }).first().locator('image')).toHaveCount(1, { timeout: 8000 })
  await page.goto(`/#/player/${DEMO}/characters`)
  await page.getByTestId('char-row').first().click()

  // A second character: New, rename, star. The list puts the active one first.
  await page.getByTestId('char-new').click()
  await expect(page.getByLabel('Character name')).toHaveValue('New character')
  await page.getByLabel('Character name').fill('Brannoch')
  await expect(page.getByTestId('char-row')).toHaveCount(2)
  await page.getByTestId('char-row').filter({ hasText: 'Brannoch' }).getByTestId('char-star').click()
  await expect(page.getByTestId('char-row').first()).toContainText('Brannoch')

  // The live Me tab shows the active character, with a switcher.
  await page.goto(`/#/player/${DEMO}/session`)
  await page.getByRole('tab', { name: /Me/ }).click()
  await expect(page.getByTestId('me-tab')).toContainText('Brannoch')
  await page.getByRole('button', { name: /Thalia/ }).click()
  await expect(page.getByTestId('me-tab')).toContainText('Thalia')

  expect(supabaseRequests, 'the demo must not send any request to the Supabase host').toEqual([])
})

test('the notebook no longer lists characters, and its spotlight card opens the Characters page', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await enterDemoPlayer(page)
  await page.goto(`/#/player/${DEMO}`)
  const chips = page.locator('.nb-chips')
  await expect(chips).toBeVisible()
  await expect(chips.getByRole('button', { name: /Character/ })).toHaveCount(0)
  // The spotlight card opens the Characters page.
  await page.getByTestId('player-character-card').click()
  await expect(page).toHaveURL(new RegExp(`#/player/${DEMO}/characters`))
})

// The account library (T-138): characters that are not in any campaign, with Assign and Unassign.
test('library: build a character with no campaign, assign it, unassign it, keep the portrait', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/')
  await page.waitForFunction(async () => (await indexedDB.databases()).some((d) => d.name === 'dnd-codex'))
  await page.evaluate(async () => {
    await new Promise<void>((res, rej) => {
      const r = indexedDB.open('dnd-codex')
      r.onerror = () => rej(r.error)
      r.onsuccess = () => {
        const tx = r.result.transaction(['campaigns', 'playerNotes'], 'readwrite')
        const t = '2026-01-01T00:00:00Z'
        tx.objectStore('campaigns').put({ id: 'lib-camp', name: 'Frozen City', role: 'player', createdAt: t, updatedAt: t })
        tx.objectStore('playerNotes').put({ id: 'lib-note', campaignId: 'lib-camp', section: 'character', title: 'Brann', body: '', tags: [], date: '', status: '', createdAt: t, updatedAt: t })
        tx.oncomplete = () => res()
        tx.onerror = () => rej(tx.error)
      }
    })
  })

  // An existing campaign character shows in the library under its campaign.
  await page.goto('/#/characters')
  await expect(page.getByTestId('lib-campaign-row')).toContainText('Brann')
  await expect(page.getByTestId('lib-campaign-row')).toContainText('Frozen City')

  // A new library character: name and portrait, no campaign.
  await page.getByTestId('lib-new').click()
  await expect(page.getByLabel('Character name')).toHaveValue('New character')
  await page.getByLabel('Character name').fill('Wanderer')
  await page.locator('.entity-image input[type=file]').setInputFiles({ name: 'w.png', mimeType: 'image/png', buffer: PNG })
  await page.getByRole('dialog').getByRole('button', { name: 'Save', exact: true }).click()
  await expect(page.locator('img.entity-image-img')).toBeVisible()
  await expect(page.getByTestId('lib-row').filter({ hasText: 'Wanderer' }).locator('.char-avatar img')).toBeVisible()

  // Assign to the campaign: it leaves the library and shows on the campaign's Characters page with its portrait.
  await page.getByTestId('lib-campaign').selectOption('lib-camp')
  await page.getByTestId('lib-assign-to').click()
  await expect(page).toHaveURL(/#\/player\/lib-camp\/characters/)
  const row = page.getByTestId('char-row').filter({ hasText: 'Wanderer' })
  await expect(row).toBeVisible()
  await expect(row.locator('.char-avatar img')).toBeVisible()
  await expect(page.getByTestId('lib-row')).toHaveCount(0)

  // Unassign: back in the library with the portrait, gone from the campaign.
  await row.click()
  await page.getByTestId('char-unassign').click()
  await expect(page.getByTestId('char-row').filter({ hasText: 'Wanderer' })).toHaveCount(0)
  await expect(page.getByTestId('lib-row').filter({ hasText: 'Wanderer' }).locator('.char-avatar img')).toBeVisible()

  // The library row can be assigned straight from the campaign page too.
  await page.getByTestId('lib-assign').click()
  await expect(page.getByTestId('char-row').filter({ hasText: 'Wanderer' })).toBeVisible()
})

test('NPC list rows show a round portrait or token icon (T-138)', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  await page.goto('/#/')
  await page.getByRole('button', { name: 'Start a campaign' }).click()
  await page.getByPlaceholder('Curse of the Shattered Crown').fill(`Thumbs ${Date.now()}`)
  await page.getByRole('button', { name: 'Create', exact: true }).click()
  await expect(page).toHaveURL(/#\/campaign\/[^/]+/)
  const cid = new URL(page.url()).hash.split('/')[2]
  await page.goto(`/#/campaign/${cid}/npcs`)
  await page.getByRole('button', { name: 'New NPC' }).first().click()
  await expect(page.getByTestId('npc-row').first().locator('.char-avatar')).toBeVisible()
})
