import { test, expect } from './fixtures'
import { ALICE, BOB, PNG, campaignRow, mapRow, openApp, putRows, readRows, signInAs } from './account-safety'

// T-199: if the previous account's data can't be cleared when another account signs in,
// the new account must not see it or send it anywhere.

test('a failed wipe hides the old data, uploads nothing, and offers retry or sign-out', async ({ page, supabaseRequests }) => {
  // Make clearing any store fail while the flag is set.
  await page.addInitScript(() => {
    const clear = IDBObjectStore.prototype.clear
    IDBObjectStore.prototype.clear = function (this: IDBObjectStore) {
      if (localStorage.getItem('e2e.failClear')) throw new DOMException('e2e: clear failed', 'UnknownError')
      return clear.call(this)
    }
  })
  await openApp(page)
  await putRows(page, 'campaigns', [campaignRow('camp-alice', 'Alice Secret Campaign')])
  await putRows(page, 'myMaps', [mapRow('map-alice', 'Alice Cave')])
  await putRows(page, 'myMapImages', [{ id: 'map-alice', dataUrl: PNG, thumbUrl: PNG }])
  await page.evaluate((a) => {
    localStorage.setItem('codex.lastUserId', a)
    localStorage.setItem('e2e.failClear', '1')
  }, ALICE)
  await signInAs(page, BOB)
  supabaseRequests.length = 0
  await page.goto('/#/tools/mymaps')
  await page.reload()

  const alert = page.getByRole('alert')
  await expect(alert).toContainText("couldn't be cleared")
  await expect(page.getByText('Alice Cave')).toHaveCount(0)
  await expect(page.getByText('Alice Secret Campaign')).toHaveCount(0)
  // Coming back to the tab must not start a sync either.
  await page.evaluate(() => {
    document.dispatchEvent(new Event('visibilitychange'))
    window.dispatchEvent(new Event('online'))
  })
  await page.waitForTimeout(1500)
  expect(supabaseRequests.filter((u) => /\/storage\/|\/user_records|\/campaign/.test(u))).toEqual([])
  await expect(page.getByRole('button', { name: 'Sign out' })).toBeVisible()

  await page.evaluate(() => localStorage.removeItem('e2e.failClear'))
  await page.getByRole('button', { name: 'Try again' }).click()
  await expect(page.getByRole('link', { name: 'Home' }).first()).toBeVisible()
  await expect(page.getByText('Alice Cave')).toHaveCount(0)
  await expect.poll(async () => (await readRows(page, 'campaigns')).length).toBe(0)
  expect(await page.evaluate(() => localStorage.getItem('codex.lastUserId'))).toBe(BOB)
  expect(supabaseRequests.filter((u) => u.includes('/storage/v1/object/my-maps'))).toEqual([])
})
