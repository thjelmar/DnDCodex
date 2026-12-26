import { test, expect } from './fixtures'
import type { Page } from '@playwright/test'
import { campaignRow, openApp, putRows } from './account-safety'

// Monster search offers SRD 5.1 monsters only (T-301). Other publishers' books on Open5e
// need license notices the app doesn't show. Open5e is mocked, and every call is recorded.

const T = '2026-01-01T00:00:00.000Z'

async function watchOpen5e(page: Page) {
  const calls: string[] = []
  await page.route(/api\.open5e\.com/, (route) => {
    calls.push(new URL(route.request().url()).pathname)
    return route.fulfill({ json: { slug: 'goblin', name: 'Goblin', size: 'Small', type: 'humanoid', armor_class: 15 } })
  })
  return calls
}

test('the encounter builder searches the bundled SRD monsters only', async ({ page }) => {
  const calls = await watchOpen5e(page)
  await openApp(page)
  await page.goto('/#/tools/encounters')
  await page.getByPlaceholder(/Search monsters/).fill('goblin')
  await expect(page.getByText('Hobgoblin', { exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: /Open5e/ })).toHaveCount(0)
  expect(calls).toEqual([])
})

test('stat block import offers SRD monsters and pasting, with no wider search', async ({ page }) => {
  const calls = await watchOpen5e(page)
  await openApp(page)
  await putRows(page, 'campaigns', [campaignRow('camp-srd', 'Goblins')])
  await putRows(page, 'npcs', [{
    id: 'npc-srd', campaignId: 'camp-srd', name: 'Snik', role: '', race: '', description: '', locationId: null,
    statBlock: '', disposition: 'hostile', tags: [], createdAt: T, updatedAt: T,
  }])
  await page.goto('/#/campaign/camp-srd/npcs?sel=npc-srd')
  await page.reload()
  await page.getByRole('button', { name: 'Import a monster' }).click()
  const box = page.getByPlaceholder(/Search a monster/)

  await box.fill('dust goblin')
  await box.press('Enter')
  await expect(page.getByText(/No SRD monster matches/)).toBeVisible()
  await expect(page.getByRole('button', { name: /Paste the stat block/ })).toBeVisible()
  await expect(page.getByRole('button', { name: /Open5e/ })).toHaveCount(0)
  expect(calls).toEqual([])

  await box.fill('goblin')
  await page.getByRole('button', { name: /^Goblin\b/ }).click()
  await expect.poll(() => calls).toEqual(['/v1/monsters/goblin/'])
})
