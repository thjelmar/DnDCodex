import { test, expect } from './fixtures'

// T-174: on a hand-built sheet the character level must be settable. Before the fix, "Total
// level" was a read-only readout (always 1 with no class rows), and clearing a class level box
// snapped it straight back to 1, so typing "3" after a backspace gave 13.

test.describe.configure({ timeout: 90000 })

const DEMO = 'demo-player-campaign-0001'

test('a hand-built sheet: set the level, it drives Prof and survives a reload', async ({ page, supabaseRequests }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/#/')
  await page.getByRole('button', { name: 'Try the live demo' }).click()
  await expect(page.locator('.demo-banner')).toBeVisible()
  await page.getByTestId('demo-player-entry').click()
  await expect(page).toHaveURL(new RegExp(`#/player/${DEMO}/session`))
  await page.goto(`/#/player/${DEMO}/characters`)

  await page.getByTestId('char-new').click()
  await page.getByLabel('Character name').fill('Brannoc Vale')
  await page.getByRole('button', { name: 'Create sheet' }).click()

  const prof = page.locator('.char-vital', { hasText: 'Prof' }).locator('.char-readout')

  // No class rows yet: the level is its own field. Edit it like a person on a phone would.
  const level = page.getByLabel('Character level')
  await level.click()
  await level.press('Backspace')
  await level.pressSequentially('5')
  await expect(level).toHaveValue('5')
  await expect(prof).toHaveText('+3')
  await level.press('Backspace')
  await level.pressSequentially('3')
  await expect(level).toHaveValue('3')
  await expect(prof).toHaveText('+2')

  // Add the Fighter class row: it starts at the sheet's level, and its box takes a retype too.
  await page.getByRole('button', { name: 'Add class' }).click()
  await page.getByPlaceholder('Class', { exact: true }).fill('Fighter')
  const classLevel = page.getByLabel('Class level')
  await expect(classLevel).toHaveValue('3')
  await classLevel.click()
  await classLevel.press('Backspace')
  await classLevel.pressSequentially('4')
  await expect(classLevel).toHaveValue('4')
  await classLevel.press('Backspace')
  await classLevel.pressSequentially('3')
  await expect(classLevel).toHaveValue('3')
  await expect(page.locator('.char-id-grid .char-readout')).toHaveText('3')

  // Wait for the autosave, reload, reopen: still level 3.
  await expect(page.getByTestId('notes-status')).toHaveText('Saving…')
  await expect(page.getByTestId('notes-status')).toHaveText('Saved')
  await page.reload()
  await page.getByTestId('char-row').filter({ hasText: 'Brannoc Vale' }).click()
  await expect(page.getByTestId('char-editor')).toBeVisible()
  await page.getByRole('button', { name: 'Edit', exact: true }).click()
  await expect(page.getByLabel('Class level')).toHaveValue('3')
  await expect(page.locator('.char-id-grid .char-readout')).toHaveText('3')
  await expect(prof).toHaveText('+2')

  expect(supabaseRequests, 'the demo must not send any request to the Supabase host').toEqual([])
})
