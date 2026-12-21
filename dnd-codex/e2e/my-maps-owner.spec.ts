import { test, expect } from './fixtures'
import type { Page } from '@playwright/test'
import { ALICE, BOB, PNG, mapRow, openApp, putRows, readRows, signInAs } from './account-safety'

// T-239: saved My maps belong to an account. Signed out, or signed in as someone else, they
// are hidden; a map that exists only on this device is never destroyed.

const image = (id: string, extra: Record<string, unknown> = {}) => ({ id, dataUrl: PNG, thumbUrl: PNG, ...extra })
const card = (page: Page, name: string) => page.getByTestId('mymaps-card').filter({ hasText: name })
const goToMaps = async (page: Page) => {
  await page.goto('/#/tools/mymaps')
  await page.reload()
  await expect(page.getByRole('heading', { name: 'My maps' })).toBeVisible()
}
const uploadedAs = async (page: Page, id: string, user: string, inCloud: boolean) => {
  const t = '2026-01-01T00:00:00.000Z'
  await putRows(page, 'myMaps', [mapRow(id, id, { ownerId: user, ...(inCloud ? { cloudAt: t } : {}) })])
  await putRows(page, 'myMapImages', [image(id, inCloud ? { uploadedFor: user } : {})])
}
const chooseSignOut = async (page: Page) => {
  await page.getByRole('button', { name: 'Sign out' }).click()
  await expect(page.getByRole('button', { name: 'Sign out' })).toHaveCount(0)
}

test('someone who never signed in still sees their maps', async ({ page, supabaseRequests }) => {
  await openApp(page)
  await putRows(page, 'myMaps', [mapRow('local', 'local')])
  await putRows(page, 'myMapImages', [image('local')])
  await goToMaps(page)
  await expect(card(page, 'local')).toBeVisible()
  expect(supabaseRequests).toEqual([])
})

test('maps saved before owners were recorded are hidden once their account is signed out', async ({ page }) => {
  await openApp(page)
  await putRows(page, 'myMaps', [mapRow('old', 'old')])
  await putRows(page, 'myMapImages', [image('old', { uploadedFor: ALICE })])
  await page.evaluate((a) => localStorage.setItem('codex.lastUserId', a), ALICE)
  await goToMaps(page)
  await expect(page.getByText(/belongs? to an account you aren't signed in to/)).toBeVisible()
  await expect(card(page, 'old')).toHaveCount(0)
  expect(await readRows(page, 'myMaps')).toHaveLength(1)
  await signInAs(page, ALICE)
  await goToMaps(page)
  await expect(card(page, 'old')).toBeVisible()
})

test('Sign out removes uploaded maps from the browser and keeps, but hides, the rest', async ({ page, supabaseRequests }) => {
  await openApp(page)
  await signInAs(page, ALICE)
  await page.evaluate((a) => localStorage.setItem('codex.lastUserId', a), ALICE)
  await uploadedAs(page, 'backed-up', ALICE, true)
  await uploadedAs(page, 'device-only', ALICE, false)
  await goToMaps(page)
  await expect(card(page, 'device-only')).toBeVisible()
  await chooseSignOut(page)
  await expect(page.getByTestId('mymaps-card')).toHaveCount(0)
  await expect.poll(async () => (await readRows(page, 'myMaps')).map((m) => m.id)).toEqual(['device-only'])
  expect((await readRows(page, 'myMapImages')).map((m) => m.id)).toEqual(['device-only'])
  expect(supabaseRequests.length).toBeGreaterThan(0)
})

test('another account neither sees nor uploads them, and they come back for their owner', async ({ page, supabaseRequests }) => {
  await openApp(page)
  await page.evaluate((a) => localStorage.setItem('codex.lastUserId', a), ALICE)
  await uploadedAs(page, 'device-only', ALICE, false)
  await signInAs(page, BOB)
  supabaseRequests.length = 0
  await goToMaps(page)
  await expect.poll(() => page.evaluate(() => localStorage.getItem('codex.lastUserId'))).toBe(BOB)
  await expect(page.getByRole('heading', { name: 'My maps' })).toBeVisible()
  await page.waitForTimeout(1500)
  await expect(page.getByTestId('mymaps-card')).toHaveCount(0)
  expect(supabaseRequests.filter((u) => u.includes('/storage/'))).toEqual([])
  expect(await readRows(page, 'pendingGlobal')).toEqual([])
  expect((await readRows(page, 'myMapImages')).map((m) => m.id)).toEqual(['device-only'])
  await signInAs(page, ALICE)
  await goToMaps(page)
  await expect(card(page, 'device-only')).toBeVisible()
})

test('account sync sends a saved map to its owner only, and pulled maps are theirs', async ({ page }) => {
  // A fake backend that accepts everything and remembers what was written to user_records.
  const writes: { owner_id: string; kind: string; data: { name?: string } }[] = []
  let cloud: unknown[] = []
  const headers = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*', 'access-control-expose-headers': '*' }
  await page.route(/\.supabase\.co\//, (route) => {
    const req = route.request()
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers })
    const records = req.url().includes('/rest/v1/user_records')
    if (records && req.method() === 'POST') writes.push(...[req.postDataJSON()].flat())
    if (records && req.method() === 'GET' && req.url().includes(ALICE)) return route.fulfill({ headers, json: cloud })
    return route.fulfill({ status: req.method() === 'GET' ? 200 : 201, headers, json: [] })
  })
  const sent = (user: string) => writes.filter((w) => w.kind === 'myMap' && w.owner_id === user).map((w) => w.data.name)

  await openApp(page)
  await page.evaluate((a) => localStorage.setItem('codex.lastUserId', a), ALICE)
  await uploadedAs(page, 'device-only', ALICE, false)
  await signInAs(page, BOB)
  await goToMaps(page)
  await expect.poll(async () => (await readRows(page, 'globalSyncState')).map((s) => s.lastSyncedAt).filter(Boolean).length).toBe(1)
  expect(sent(BOB)).toEqual([])

  const t = '2026-02-02T00:00:00.000Z'
  cloud = [{ kind: 'myMap', id: 'from-cloud', data: mapRow('from-cloud', 'from-cloud', { updatedAt: t }), deleted: false, updated_at: t }]
  await signInAs(page, ALICE)
  await goToMaps(page)
  await expect.poll(() => sent(ALICE)).toContain('device-only')
  await expect.poll(async () => (await readRows(page, 'myMaps')).find((m) => m.id === 'from-cloud')).toMatchObject({ ownerId: ALICE, cloudAt: t })
  await expect
    .poll(async () => (await readRows(page, 'myMaps')).find((m) => m.id === 'device-only')?.cloudAt)
    .toBe('2026-01-01T00:00:00.000Z')
})
