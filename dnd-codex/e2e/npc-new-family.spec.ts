import { test, expect } from './fixtures'

// T-115: choosing "New family…" on an NPC sheet creates the family, saves the
// NPC's family right away, and opens the Families tab so the owner can name it.
// A "Back to <NPC>" link on that page returns straight to the same NPC.

const familySelect = 'select:has(option[value="__new__"])'

test('New family on an NPC sheet saves the link, opens Families, and links back', async ({ page }) => {
  await page.goto('/#/')
  await page.getByRole('button', { name: 'Start a campaign' }).click()
  await page.getByPlaceholder('Curse of the Shattered Crown').fill(`E2E Family ${Date.now()}`)
  await page.getByRole('button', { name: 'Create', exact: true }).click()
  await expect(page).toHaveURL(/#\/campaign\/([^/]+)/)
  const campaignUrl = page.url().split('?')[0]

  await page.goto(`${campaignUrl}/npcs`)
  await page.getByRole('button', { name: 'New NPC', exact: true }).click()
  await page.locator(familySelect).selectOption('__new__')

  await expect(page).toHaveURL(/\/families\?fromNpc=/)
  await expect(page.getByRole('heading', { name: 'Families' })).toBeVisible()
  await expect(page.locator('input[value="New family"]')).toHaveCount(1)

  // The link goes straight back to the same NPC, with the family already saved.
  await page.getByRole('link', { name: /Back to New NPC/ }).click()
  await expect(page.locator(familySelect)).toBeVisible()
  await expect(page.locator(familySelect)).not.toHaveValue('')
})
