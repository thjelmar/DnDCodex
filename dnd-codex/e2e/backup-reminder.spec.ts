import type { Page } from '@playwright/test'
import { test, expect } from './fixtures'

// Security H6 (T-158): the app asks for persistent storage, the Backup page shows the
// result in plain language, and a dismissable reminder nudges local-only users to
// download a backup. The browser's storage manager is stubbed so each answer
// (granted, denied, unsupported) is tested on purpose. Signed out, local only.

type Answer = 'granted' | 'denied' | 'unsupported'

async function stubPersist(page: Page, answer: Answer) {
  await page.addInitScript((a: Answer) => {
    const w = window as unknown as { __persistCalls: number }
    w.__persistCalls = 0
    // Patch the prototype: WebKit ignores plain assignments on the navigator.storage instance.
    const proto = Object.getPrototypeOf(navigator.storage) as object
    const define = (name: string, value: unknown) =>
      Object.defineProperty(proto, name, { value, configurable: true, writable: true })
    if (a === 'unsupported') {
      define('persist', undefined)
      define('persisted', undefined)
      return
    }
    let granted = false
    define('persisted', async () => granted)
    define('persist', async () => {
      w.__persistCalls++
      granted = a === 'granted'
      return granted
    })
  }, answer)
}

async function createCampaign(page: Page, name: string) {
  await page.goto('/#/')
  await page.getByRole('button', { name: 'Start a campaign' }).click()
  await page.getByPlaceholder('Curse of the Shattered Crown').fill(name)
  await page.getByRole('button', { name: 'Create', exact: true }).click()
  await expect(page).toHaveURL(/#\/campaign\/[^/]+/)
  await expect(page.getByRole('heading', { name }).first()).toBeVisible()
}

const reminder = (page: Page) => page.getByTestId('backup-reminder')
const persistCalls = (page: Page) => page.evaluate(() => (window as unknown as { __persistCalls: number }).__persistCalls)

test.describe('storage persistence and backup reminder', () => {
  test('denied: asks on startup and after the first campaign, reminds, and "Not now" snoozes it', async ({ page, supabaseRequests }) => {
    await stubPersist(page, 'denied')
    await page.goto('/#/')
    await expect.poll(() => persistCalls(page)).toBe(1)
    // Nothing stored yet: nothing to remind about.
    await expect(page.getByRole('button', { name: 'Start a campaign' })).toBeVisible()
    await expect(reminder(page)).toHaveCount(0)

    await createCampaign(page, `H6 Denied ${Date.now()}`)
    await expect.poll(() => persistCalls(page)).toBe(2)
    await expect(reminder(page)).toBeVisible()
    await expect(reminder(page)).toContainText('Safari does after 7 days')

    await reminder(page).getByRole('button', { name: 'Not now' }).click()
    await expect(reminder(page)).toHaveCount(0)
    await page.reload()
    await expect(page.getByRole('heading').first()).toBeVisible()
    await expect(reminder(page)).toHaveCount(0)

    await page.goto('/#/backup')
    await expect(page.getByTestId('persist-status')).toContainText('Protected storage is off')
    await expect(page.getByRole('button', { name: 'Ask the browser again' })).toBeVisible()
    expect(supabaseRequests).toEqual([])
  })

  test('"Back up now" downloads the backup and quiets the reminder', async ({ page }) => {
    await stubPersist(page, 'denied')
    await createCampaign(page, `H6 Backup ${Date.now()}`)
    await expect(reminder(page)).toBeVisible()

    const download = page.waitForEvent('download')
    await reminder(page).getByRole('button', { name: 'Back up now' }).click()
    expect((await download).suggestedFilename()).toMatch(/^squonks-table-backup-\d{4}-\d{2}-\d{2}\.json$/)
    await expect(reminder(page)).toHaveCount(0)
    const last = await page.evaluate(() => localStorage.getItem('codex.backup.lastExportAt'))
    expect(Number(last)).toBeGreaterThan(0)

    await page.reload()
    await expect(page.getByRole('heading').first()).toBeVisible()
    await expect(reminder(page)).toHaveCount(0)
  })

  test('granted: no reminder for a new campaign, and the Backup page says storage is protected', async ({ page }) => {
    await stubPersist(page, 'granted')
    await createCampaign(page, `H6 Granted ${Date.now()}`)
    await page.waitForTimeout(300)
    await expect(reminder(page)).toHaveCount(0)
    await page.goto('/#/backup')
    await expect(page.getByTestId('persist-status')).toContainText('Protected storage is on')
    await expect(page.getByRole('button', { name: 'Ask the browser again' })).toHaveCount(0)
  })

  test('unsupported: the app still loads, reminds, and explains', async ({ page }) => {
    const errors: string[] = []
    page.on('pageerror', (e) => errors.push(e.message))
    await stubPersist(page, 'unsupported')
    await createCampaign(page, `H6 Unsupported ${Date.now()}`)
    await expect(reminder(page)).toBeVisible()
    await page.goto('/#/backup')
    await expect(page.getByTestId('persist-status')).toContainText('Protected storage isn’t available')
    expect(errors).toEqual([])
  })

  test('the Backup page export also records the backup time', async ({ page }) => {
    await stubPersist(page, 'denied')
    await page.goto('/#/backup')
    const download = page.waitForEvent('download')
    await page.getByRole('button', { name: /Download JSON backup/ }).click()
    await download
    await expect.poll(() => page.evaluate(() => localStorage.getItem('codex.backup.lastExportAt'))).not.toBeNull()
  })
})
