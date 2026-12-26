import { test, expect } from './fixtures'
import type { Page } from '@playwright/test'
import { ALICE, campaignRow, openApp, putRows, readRows, signInAs } from './account-safety'

// T-296: Sign out removes the account's cached data that the account already holds, and
// keeps anything that may exist only on this device.

const T = '2026-01-01T00:00:00.000Z'

// Campaign tables that hang off a campaign, beyond the ones in every earlier version.
const WORLD_TABLES = ['worldMaps', 'plotThreads', 'timelineEvents', 'families', 'raceGroups']

// The account-level tables: [table, cloud kind, key field, key of the backed-up row, key of the other].
const GLOBAL = [
  ['templates', 'template', 'id', '11111111-0000-4000-8000-000000000001', '11111111-0000-4000-8000-000000000002'],
  ['characters', 'character', 'id', '22222222-0000-4000-8000-000000000001', '22222222-0000-4000-8000-000000000002'],
  ['genTables', 'genTable', 'slot', 'tavern-name', 'npc-name'],
  ['duelHistory', 'duelRecord', 'day', '2026-01-01', '2026-01-02'],
  ['overviewLayout', 'overviewLayout', 'id', '33333333-0000-4000-8000-000000000001', '33333333-0000-4000-8000-000000000002'],
  ['campaignPins', 'campaignPins', 'id', '44444444-0000-4000-8000-000000000001', '44444444-0000-4000-8000-000000000002'],
] as const

const headers = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': '*',
  'access-control-allow-methods': '*',
  'access-control-expose-headers': '*',
}

/** A fake backend that serves `cloud.rows` as the account's saved data. */
async function fakeCloud(page: Page) {
  const cloud: { rows: unknown[]; down: boolean } = { rows: [], down: false }
  await page.route(/\.supabase\.co\//, (route) => {
    const req = route.request()
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers })
    const read = req.method() === 'GET' && req.url().includes('/rest/v1/user_records')
    if (read && cloud.down) return route.fulfill({ status: 500, headers, json: { message: 'down' } })
    // The sync pull asks for rows newer than its cursor: nothing is new during the test.
    if (read && !req.url().includes('updated_at=gt.')) return route.fulfill({ headers, json: cloud.rows })
    return route.fulfill({ status: req.method() === 'GET' ? 200 : 201, headers, json: [] })
  })
  return cloud
}

/** Signs in and waits for the first sync, so rows added afterwards are not queued. */
async function signedIn(page: Page) {
  await openApp(page)
  await signInAs(page, ALICE)
  await page.reload()
  await expect.poll(async () => (await readRows(page, 'globalSyncState'))[0]?.lastSyncedAt ?? null).not.toBeNull()
}

const chooseSignOut = async (page: Page) => {
  await page.getByRole('button', { name: 'Sign out' }).click()
  await expect(page.getByRole('button', { name: 'Sign out' })).toHaveCount(0)
}

const keys = async (page: Page, table: string, keyField = 'id') =>
  (await readRows(page, table)).map((r) => r[keyField]).sort()

test('Sign out removes the world data of campaigns that are fully synced', async ({ page }) => {
  await fakeCloud(page)
  await signedIn(page)
  const sync = (campaignId: string) => ({ campaignId, ownerId: ALICE, pullCursor: T, lastSyncedAt: T, lastError: null })
  await putRows(page, 'syncState', [sync('synced'), sync('unsent')])
  await putRows(page, 'pending', [{ id: 9999, table: 'notes', recordId: 'n', campaignId: 'unsent', op: 'put', at: T }])
  await putRows(page, 'campaigns', [campaignRow('synced', 'Synced'), campaignRow('unsent', 'Unsent')])
  for (const table of WORLD_TABLES) {
    await putRows(page, table, ['synced', 'unsent'].map((c) => ({ id: `${table}-${c}`, campaignId: c, updatedAt: T })))
  }
  await chooseSignOut(page)
  for (const table of WORLD_TABLES) await expect.poll(() => keys(page, table)).toEqual([`${table}-unsent`])
})

test('Sign out removes account data the account holds, and keeps the rest', async ({ page }) => {
  const cloud = await fakeCloud(page)
  await signedIn(page)
  for (const [table, kind, keyField, saved, other] of GLOBAL) {
    const row = (key: string) => ({ [keyField]: key, updatedAt: T, label: 'x', nested: { b: 2, a: 1 } })
    await putRows(page, table, [row(saved), row(other)])
    // The account holds `saved` as it is here (key order aside), and an older `other`.
    cloud.rows.push({ kind, data: { nested: { a: 1, b: 2 }, label: 'x', updatedAt: T, [keyField]: saved } })
    cloud.rows.push({ kind, data: { ...row(other), label: 'older' } })
  }
  await chooseSignOut(page)
  for (const [table, , keyField, , other] of GLOBAL) expect(await keys(page, table, keyField)).toEqual([other])
})

test('Sign out keeps account data when the account cannot be checked', async ({ page }) => {
  const cloud = await fakeCloud(page)
  await signedIn(page)
  const row = { id: '11111111-0000-4000-8000-000000000001', kind: 'session', label: 'x', data: {}, updatedAt: T }
  await putRows(page, 'templates', [row])
  cloud.rows.push({ kind: 'template', data: row })
  cloud.down = true
  await chooseSignOut(page)
  expect(await readRows(page, 'templates')).toHaveLength(1)
})
