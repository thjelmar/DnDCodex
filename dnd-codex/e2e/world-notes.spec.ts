import { test, expect } from './fixtures'

// T-209: the empty World notes page says what it's for, once, with examples.
test('an example starts a note with that title, without making a second one', async ({ page }) => {
  await page.goto('/#/')
  await page.getByRole('button', { name: 'Start a campaign' }).click()
  await page.getByPlaceholder('Curse of the Shattered Crown').fill(`Lore ${Date.now()}`)
  await page.getByRole('button', { name: 'Create', exact: true }).click()
  await expect(page).toHaveURL(/#\/campaign\/[^/]+/)
  const cid = new URL(page.url()).hash.split('/')[2]

  await page.goto(`/#/campaign/${cid}/notes`)
  const intro = page.getByText('World notes hold anything about your world')
  await expect(intro).toHaveCount(1)

  await page.getByRole('button', { name: 'Gods', exact: true }).click()
  const title = page.locator('input.input').first()
  await expect(title).toHaveValue('Gods')

  // Keep the note, then pick the same example again from the empty pane.
  await title.fill('gods')
  await page.waitForTimeout(800)
  await page.reload()
  await expect(intro).toHaveCount(1)
  await page.getByRole('button', { name: 'Gods', exact: true }).click()
  await expect(title).toHaveValue('gods')
  await expect(page.locator('.list-row')).toHaveCount(1)
})
