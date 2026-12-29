import { test, expect } from './fixtures'

// The Overview prep checklist and recently-edited feed on a real page (T-70).
// Local-first and signed out. Demo mode makes no cloud requests; the existing
// demo-isolation spec covers the Overview, which now includes these panels.

test('a new campaign shows an unticked checklist and an empty feed, then the feed picks up an edit', async ({ page }) => {
  await page.goto('/#/')
  await page.getByRole('button', { name: 'Start a campaign' }).click()
  await page.getByPlaceholder('Curse of the Shattered Crown').fill(`E2E Prep ${Date.now()}`)
  await page.getByRole('button', { name: 'Create', exact: true }).click()
  await expect(page).toHaveURL(/#\/campaign\/[^/]+/)

  const prep = page.getByRole('region', { name: 'Prep checklist' })
  await expect(prep).toContainText('0 of 2 done')
  // Scheduling lives on the Next session card (T-308).
  await expect(prep.getByRole('link', { name: /Schedule the next session/ })).toHaveCount(0)
  await expect(page.getByRole('button', { name: /Plan and set date/ })).toHaveCount(1)
  await expect(prep.getByRole('link', { name: /Log your first session/ })).toBeVisible()
  await expect(prep.getByRole('link', { name: /Write the world overview/ })).toBeVisible()

  // Placement: the checklist sits under the one "Recent" list, and the World overview
  // stays first.
  const top = async (name: string) =>
    (await page.getByRole('heading', { name, exact: true }).boundingBox())!.y
  const ys = [await top('World overview'), await top('Recent'), await top('Prep checklist')]
  expect(ys).toEqual([...ys].sort((a, b) => a - b))

  // The world overview item opens the Edit campaign dialog.
  await prep.getByRole('link', { name: /Write the world overview/ }).click()
  await expect(page.getByRole('dialog', { name: 'Edit Campaign' })).toBeVisible()
  await page.getByRole('button', { name: 'Cancel' }).click()
  await expect(page.getByRole('dialog', { name: 'Edit Campaign' })).toBeHidden()
  await expect(page).toHaveURL(/#\/campaign\/[^/?]+$/)

  const feed = page.getByRole('region', { name: 'Recent' })
  await expect(feed).toContainText('Nothing yet')

  // Add a session: the checklist now asks for its recap, and the feed lists it.
  // Navigate by URL: the sidebar's Prep group may be collapsed (#137), so a click on
  // its Sessions link would depend on which branch this runs on.
  const campaignId = new URL(page.url()).hash.split('/')[2]
  await page.goto(`/#/campaign/${campaignId}/sessions`)
  await page.getByRole('button', { name: 'New Session' }).click()
  await expect(page.getByText('Session 1').first()).toBeVisible()
  // A blank sheet is not kept (T-125), so give the session a title of its own.
  await page.locator('input.input').first().fill('Session 1: the arrival')
  await page.waitForTimeout(900)
  await page.goBack()
  await expect(page).toHaveURL(/#\/campaign\/[^/]+$/)

  await expect(prep.getByRole('link', { name: /Write the recap for Session 1/ })).toBeVisible()
  await expect(feed.getByRole('link', { name: /Session 1/ })).toBeVisible()
  await expect(feed).not.toContainText('Nothing yet')
})
