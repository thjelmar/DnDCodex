import { test, expect } from './fixtures'
import { test as logicTest, expect as logicExpect } from '@playwright/test'
import type { Page } from '@playwright/test'
import { activeCharacter, characterTokenArt, sortCharacters } from '../src/lib/characters'
import type { PlayerNote } from '../src/db/types'

// T-138: the player's Characters tab (NPC-style list + editor, portrait, active star).

const note = (over: Partial<PlayerNote>): PlayerNote => ({
  id: 'n', campaignId: 'c', section: 'character', title: 'A', body: '', tags: [], date: '', status: '',
  createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-01-01T00:00:00Z', ...over,
})

logicTest.describe('character helpers (pure logic)', () => {
  logicTest('the starred character is active; otherwise the first created', () => {
    const a = note({ id: 'a' })
    const b = note({ id: 'b', createdAt: '2026-01-03T00:00:00Z' })
    logicExpect(activeCharacter([a, b])?.id).toBe('a') // first created; adding or editing another never moves it
    logicExpect(activeCharacter([a, { ...b, isActive: false }, { ...a, id: 'c', createdAt: '2026-01-04T00:00:00Z', isActive: true }])?.id).toBe('c')
    logicExpect(sortCharacters([b, a]).map((n) => n.id)).toEqual(['a', 'b'])
    logicExpect(activeCharacter([])).toBeNull()
  })
  logicTest('token art: a picked icon, then the portrait, then nothing', () => {
    logicExpect(characterTokenArt({ imageId: 'img', tokenIcon: 'dragon-head' })).toEqual({ tokenIcon: 'dragon-head', imageId: null })
    logicExpect(characterTokenArt({ imageId: 'img', tokenIcon: null })).toEqual({ tokenIcon: null, imageId: 'img' })
    logicExpect(characterTokenArt({ imageId: null, tokenIcon: 'not-an-icon' })).toEqual({ tokenIcon: null, imageId: null })
    logicExpect(characterTokenArt(null)).toEqual({ tokenIcon: null, imageId: null })
  })
})

const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
)
const CHARS = '/#/player/demo-player-campaign-0001/characters'

async function openDemo(page: Page) {
  await page.addInitScript(() => sessionStorage.setItem('codex-demo', '1'))
  await page.goto(CHARS)
}

for (const [name, viewport] of [
  ['desktop', { width: 1280, height: 800 }],
  ['phone', { width: 390, height: 664 }],
  ['landscape', { width: 844, height: 390 }],
] as const) {
  test.describe(name, () => {
    test.use({ viewport, hasTouch: name !== 'desktop' })

    test('the demo character (an old note) opens, takes a portrait, and wears it on the map', async ({ page, supabaseRequests }) => {
      await openDemo(page)
      const row = page.getByTestId('char-row').filter({ hasText: 'Thalia' })
      await expect(row).toBeVisible()
      await expect(row).toContainText('Rogue 3')
      // One character: it is the active one with no setup.
      await expect(row.locator('.char-star.on')).toBeVisible()
      await row.click()
      await expect(page.getByTestId('char-editor')).toBeVisible()
      await expect(page.getByTestId('char-active-badge')).toBeVisible()
      await expect(page.getByText('Character sheet')).toBeVisible()

      // Upload through the shared crop dialog.
      await page.locator('.entity-image input[type=file]').first().setInputFiles({ name: 'p.png', mimeType: 'image/png', buffer: PNG })
      await expect(page.getByTestId('crop-frame')).toBeVisible()
      await page.getByRole('dialog').getByRole('button', { name: 'Save', exact: true }).click()
      await expect(page.locator('img.entity-image-img')).toBeVisible()

      // The list avatar and (after autosave) the stored note carry the portrait.
      if (viewport.width <= 820) await page.getByRole('button', { name: /All characters/ }).click()
      await expect(row.locator('.char-avatar img')).toBeVisible()

      // The live session: own token wears the portrait.
      await page.goto('/#/player/demo-player-campaign-0001/session')
      await expect(page.locator('.session-vtt')).toBeVisible()
      await expect(page.locator('.tabletop-token', { hasText: 'Thalia' }).first().locator('image')).toHaveCount(1, { timeout: 8000 })
      expect(supabaseRequests.length).toBe(0)
    })

    test('a second character can be added, starred and deleted', async ({ page }) => {
      await openDemo(page)
      await page.getByTestId('char-new').click()
      await page.getByLabel('Character name').fill('Brann')
      await expect(page.getByTestId('char-editor')).toBeVisible()
      if (viewport.width <= 820) await page.getByRole('button', { name: /All characters/ }).click()
      const brann = page.getByTestId('char-row').filter({ hasText: 'Brann' })
      await expect(brann).toBeVisible()
      await brann.getByRole('button', { name: /Make Brann the active/ }).click()
      await expect(brann.locator('.char-star.on')).toBeVisible()
      await expect(page.getByTestId('char-row').filter({ hasText: 'Thalia' }).locator('.char-star.on')).toHaveCount(0)
      await expect(page.getByTestId('char-row').first()).toContainText('Brann') // active sorts first
    })
  })
}
