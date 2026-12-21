import { test, expect } from './fixtures'
import { groupSessions } from '../src/lib/sessionGroups'

// T-271: the Sessions list splits into Upcoming and Past.

const s = (id: string, date: string) => ({ id, date })
const ids = (l: { id: string }[]) => l.map((x) => x.id)

test('groupSessions: today is upcoming, upcoming runs soonest first, past runs newest first', () => {
  const g = groupSessions(
    [s('old', '2026-01-01'), s('later', '2027-02-01'), s('today', '2026-12-21'), s('last', '2026-12-20'), s('soon', '2026-12-22')],
    '2026-12-21',
  )
  expect(ids(g.upcoming)).toEqual(['today', 'soon', 'later'])
  expect(ids(g.past)).toEqual(['last', 'old'])
})

test('groupSessions: an undated session goes last in upcoming; empty groups are empty', () => {
  expect(ids(groupSessions([s('none', ''), s('soon', '2026-12-22')], '2026-12-21').upcoming)).toEqual(['soon', 'none'])
  const g = groupSessions([s('a', '2020-01-01')], '2026-12-21')
  expect(g.upcoming).toEqual([])
  expect(ids(g.past)).toEqual(['a'])
  expect(groupSessions([], '2026-12-21')).toEqual({ upcoming: [], past: [] })
})

function iso(offsetDays: number): string {
  const d = new Date()
  d.setDate(d.getDate() + offsetDays)
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10)
}

test('the Sessions page shows Upcoming and Past groups in order', async ({ page }) => {
  await page.goto('/#/')
  await page.getByRole('button', { name: 'Start a campaign' }).click()
  await page.getByPlaceholder('Curse of the Shattered Crown').fill(`Groups ${Date.now()}`)
  await page.getByRole('button', { name: 'Create', exact: true }).click()
  await expect(page).toHaveURL(/#\/campaign\/[^/]+/)
  const id = new URL(page.url()).hash.split('/')[2]
  await page.goto(`/#/campaign/${id}/sessions`)

  // Seed through IndexedDB so the dates are exact.
  await page.evaluate(
    ([cid, dates]) =>
      new Promise<void>((resolve, reject) => {
        const open = indexedDB.open('dnd-codex')
        open.onerror = () => reject(open.error)
        open.onsuccess = () => {
          const db = open.result
          const tx = db.transaction('sessions', 'readwrite')
          const now = new Date().toISOString()
          Object.entries(dates).forEach(([title, date]) =>
            tx.objectStore('sessions').put({
              id: crypto.randomUUID(), campaignId: cid, title, date, tags: [], notes: '<p>x</p>', dmNotes: '',
              createdAt: now, updatedAt: now,
            }),
          )
          tx.oncomplete = () => (db.close(), resolve())
          tx.onerror = () => reject(tx.error)
        }
      }),
    [id, { Yesterday: iso(-1), Today: iso(0), Tomorrow: iso(1), 'Last month': iso(-30) }] as const,
  )

  const upcoming = page.getByRole('region', { name: 'Upcoming' })
  const past = page.getByRole('region', { name: 'Past' })
  await expect(upcoming.locator('.list-row .title')).toHaveText(['Today', 'Tomorrow'])
  await expect(past.locator('.list-row .title')).toHaveText(['Yesterday', 'Last month'])
})

// T-277: on a phone, "All sessions" returns to the list and stays there.
async function seedTwoSessions(page: import('@playwright/test').Page) {
  await page.goto('/#/')
  await page.getByRole('button', { name: 'Start a campaign' }).click()
  await page.getByPlaceholder('Curse of the Shattered Crown').fill(`Back ${Date.now()}`)
  await page.getByRole('button', { name: 'Create', exact: true }).click()
  await expect(page).toHaveURL(/#\/campaign\/[^/]+/)
  const id = new URL(page.url()).hash.split('/')[2]
  await page.goto(`/#/campaign/${id}/sessions`)
  await page.evaluate(
    ([cid, dates]) =>
      new Promise<void>((resolve, reject) => {
        const open = indexedDB.open('dnd-codex')
        open.onerror = () => reject(open.error)
        open.onsuccess = () => {
          const db = open.result
          const tx = db.transaction('sessions', 'readwrite')
          const now = new Date().toISOString()
          Object.entries(dates).forEach(([title, date]) =>
            tx.objectStore('sessions').put({
              id: crypto.randomUUID(), campaignId: cid, title, date, tags: [], notes: '<p>x</p>', dmNotes: '',
              createdAt: now, updatedAt: now,
            }),
          )
          tx.oncomplete = () => (db.close(), resolve())
          tx.onerror = () => reject(tx.error)
        }
      }),
    [id, { 'Back one': iso(-1), 'Back two': iso(-2) }] as const,
  )
}

test('on a phone, All sessions shows the list and no session is re-picked', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 })
  await seedTwoSessions(page)
  const row = page.locator('.list-row .title', { hasText: 'Back two' })
  await expect(row).toBeVisible()
  await row.click()
  await page.getByRole('button', { name: 'All sessions' }).click()
  await expect(page.locator('.list-row .title', { hasText: 'Back two' })).toBeVisible()
  await page.waitForTimeout(500)
  await expect(page.getByRole('button', { name: 'All sessions' })).toHaveCount(0)
  await expect(page.locator('.list-row .title')).toHaveCount(2)
})

test('on a wide screen, a session is still auto-picked', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  await seedTwoSessions(page)
  await expect(page.locator('input.input').first()).toHaveValue('Back one')
})
