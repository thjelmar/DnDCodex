import { test, expect } from '@playwright/test'
import { canLinkDoorTo, doorLinkPatch, doorTokenDefaults } from '../src/lib/doorToken'
import { normalizeKind, resolveKind } from '../src/lib/tokenKind'
import { playerVisibleTokens } from '../src/lib/tabletop'
import type { SceneToken } from '../src/db/types'

// Door tokens (T-217): a new door is hidden from players, a revealed door reaches
// them (without its link), and a door can't link to its own map. Pure logic, no browser.

const door = (extra: Partial<SceneToken> = {}): SceneToken => ({
  id: 'd1', color: '#fff', col: 2, row: 3, size: 1, ...doorTokenDefaults(), ...extra,
})

test.describe('door token', () => {
  test('is filed under Doors and starts hidden', () => {
    expect(normalizeKind('door')).toBe('door')
    expect(resolveKind(door())).toBe('door')
    expect(door().hidden).toBe(true)
  })

  test('a new door is not sent to players', () => {
    expect(playerVisibleTokens([door()], null)).toHaveLength(0)
  })

  test('a revealed door reaches players', () => {
    const revealed = door({ ...doorLinkPatch('A', 'B'), hidden: false })
    expect(playerVisibleTokens([revealed], null).map((t) => t.id)).toEqual(['d1'])
  })

  test('the hide switch is the only gate: revealing flips it, hiding again withdraws it', () => {
    const d = door()
    expect(playerVisibleTokens([{ ...d, hidden: false }], null)).toHaveLength(1)
    expect(playerVisibleTokens([{ ...d, hidden: true }], null)).toHaveLength(0)
  })

  test('links, unlinks, and refuses its own map', () => {
    expect(canLinkDoorTo('A', 'B')).toBe(true)
    expect(canLinkDoorTo('A', 'A')).toBe(false)
    expect(doorLinkPatch('A', 'B')).toEqual({ doorSceneId: 'B' })
    expect(doorLinkPatch('A', 'A')).toEqual({ doorSceneId: undefined })
    expect(doorLinkPatch('A', '')).toEqual({ doorSceneId: undefined })
    expect(doorLinkPatch('A', null)).toEqual({ doorSceneId: undefined })
  })
})

// In the studio: Object menu > Door adds a hidden door; the inspector links and unlinks it.
test.describe('door token in the studio', () => {
  test('adds a hidden door, links it to another map, and unlinks it', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.addInitScript(() => sessionStorage.setItem('codex-demo', '1'))
    await page.goto('/#/campaign/demo-campaign-0001/battlemap')
    await page.locator('.battlemap-maps .list-row').first().click()
    await expect(page.getByTestId('bm-studio')).toBeVisible()
    // The demo has one map; add a second, then come back to the first.
    await page.getByRole('button', { name: 'New battle map' }).click()
    await page.getByRole('button', { name: 'Switch battle map' }).click()
    await page.getByRole('menuitemradio').first().click()
    await page.getByRole('button', { name: 'Add object' }).click()
    await page.getByTestId('add-door').click()
    const link = page.getByTestId('door-link')
    await expect(link).toBeVisible()
    // New doors start hidden: the inspector's hide switch is on.
    await expect(page.getByLabel(/hidden from players/i).first()).toBeChecked()
    const others = await link.locator('option').count()
    expect(others).toBeGreaterThan(1)
    await link.selectOption({ index: 1 })
    await expect(link).not.toHaveValue('')
    await link.selectOption('')
    await expect(link).toHaveValue('')
  })
})
