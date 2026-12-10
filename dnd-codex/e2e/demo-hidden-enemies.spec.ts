import { test, expect } from './fixtures'
import type { Page } from '@playwright/test'

// T-197: the demo has hidden enemies, so the owner can try hiding and revealing
// without a real live session. The battle map scene holds a hidden token, and the
// demo live session lets the DM stage hidden enemies while gathering initiative and
// reveal them with the Run panel's eye button. Revealing mid-gathering re-renders
// the player's board, the path that crashed in T-176.

const lurker = (page: Page) => page.locator('.tabletop-token', { hasText: 'Goblin Lurker' })

test('the demo battle map has a hidden enemy that Preview as player leaves out', async ({ page, supabaseRequests }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.addInitScript(() => sessionStorage.setItem('codex-demo', '1'))
  await page.goto('/#/campaign/demo-campaign-0001/battlemap')
  await page.locator('.battlemap-maps .list-row', { hasText: 'The Gilded Stag — Brawl' }).click()
  await expect(page.getByTestId('bm-studio')).toBeVisible()

  // The DM sees it, marked hidden.
  await expect(lurker(page)).toHaveCount(1)
  await expect(lurker(page)).toHaveClass(/hidden-token/)

  // The player preview doesn't show it; the visible enemies stay.
  await page.getByRole('button', { name: /Preview as player/ }).click()
  await expect(page.getByRole('status').filter({ hasText: 'Player preview' })).toBeVisible()
  await expect(page.locator('.tabletop-token', { hasText: 'Mordrek' })).toHaveCount(1)
  await expect(lurker(page)).toHaveCount(0)
  expect(supabaseRequests).toEqual([])
})

test('demo live session: the DM stages hidden enemies while gathering and reveals one', async ({ page, supabaseRequests }) => {
  await page.goto('/#/')
  await page.getByRole('button', { name: 'Try the live demo' }).click()
  await page.getByTestId('demo-player-entry').click()
  await page.getByTestId('demo-controls-toggle').click()
  await page.getByRole('tab', { name: /Initiative/ }).click()

  // Staging needs an open initiative call.
  await expect(page.getByTestId('demo-stage')).toBeDisabled()
  await page.getByTestId('demo-ask').click()

  // Two hidden enemies: neither shows on the player's map or initiative.
  await page.getByTestId('demo-stage').click()
  await page.getByTestId('demo-stage').click()
  const staged = page.getByTestId('demo-staged')
  await expect(staged.getByTestId('hide-from-players')).toHaveCount(2)
  await expect(staged.getByRole('button', { name: 'Show Goblin Lurker to players' })).toHaveCount(1)
  await expect(lurker(page)).toHaveCount(0)
  await expect(page.getByTestId('initiative-list')).not.toContainText('Goblin Lurker')

  // Reveal the first with the same eye button as the Run panel, mid-gathering.
  await staged.getByRole('button', { name: 'Show Goblin Lurker to players' }).click()
  await expect(staged.getByRole('button', { name: 'Hide Goblin Lurker from players' })).toHaveCount(1)
  await expect(lurker(page)).toHaveCount(1)
  await expect(page.locator('.tabletop-token', { hasText: 'Goblin Skulker' })).toHaveCount(0)
  // Like the real app, enemy rows join the players' order when combat starts.
  await expect(page.getByTestId('gathering-hint')).toBeVisible()
  await expect(page.getByTestId('initiative-list')).not.toContainText('Goblin Lurker')
  await expect(page.getByText('Something went wrong')).toHaveCount(0)

  // Join, then start: the revealed enemy has a row; the hidden one still has none.
  await page.getByTestId('initiative-strip').getByTestId('join-initiative').click()
  await page.getByTestId('join-submit').click()
  await page.getByTestId('demo-start').click()
  await expect(page.getByTestId('top-round')).toContainText('Round 1')
  await expect(page.getByTestId('dock-row').filter({ hasText: 'Goblin Lurker' })).toBeVisible()
  await expect(page.getByTestId('dock-row').filter({ hasText: 'Goblin Skulker' })).toHaveCount(0)

  // Revealing during the fight adds the row and the token straight away.
  await staged.getByRole('button', { name: 'Show Goblin Skulker to players' }).click()
  await expect(page.getByTestId('dock-row').filter({ hasText: 'Goblin Skulker' })).toBeVisible()
  await expect(page.locator('.tabletop-token', { hasText: 'Goblin Skulker' })).toHaveCount(1)
  // Hiding it again takes both away.
  await staged.getByRole('button', { name: 'Hide Goblin Skulker from players' }).click()
  await expect(page.getByTestId('dock-row').filter({ hasText: 'Goblin Skulker' })).toHaveCount(0)
  await expect(page.locator('.tabletop-token', { hasText: 'Goblin Skulker' })).toHaveCount(0)

  await expect(page.getByText('Something went wrong')).toHaveCount(0)
  expect(supabaseRequests).toEqual([])
})
