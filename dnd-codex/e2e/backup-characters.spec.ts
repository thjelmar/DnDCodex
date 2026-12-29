import { readFile } from 'node:fs/promises'
import { test, expect } from './fixtures'
import type { Page } from '@playwright/test'
import { PNG, campaignRow, openApp, putRows, readRows } from './account-safety'

// T-263: the backup holds My characters, old files still restore, and a restore never
// rolls a character back or leaves it in two places.

const T = '2026-01-01T00:00:00.000Z'
const LATER = '2026-06-01T00:00:00.000Z'
const PLAYER_CAMPAIGN = { ...campaignRow('camp-1', 'Sunken Keep'), role: 'player' }

function character(id: string, title: string, extra: Record<string, unknown> = {}) {
  return {
    id, title, body: `<p>${title}'s story</p>`, tags: ['hero'], portrait: PNG, tokenIcon: null,
    characterData: null, createdAt: T, updatedAt: T, ...extra,
  }
}

async function exportFile(page: Page) {
  await page.goto('/#/backup')
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Download JSON backup' }).click()
  return JSON.parse(await readFile(await (await download).path(), 'utf8'))
}

async function importFile(page: Page, data: unknown, mode: 'merge' | 'replace') {
  await page.goto('/#/backup')
  await page.locator('select').selectOption(mode)
  await page.locator('input[type=file]').setInputFiles({ name: 'b.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(data)) })
  if (mode === 'replace') await page.getByRole('button', { name: 'Replace', exact: true }).click()
  await expect(page.locator('.toast')).toContainText('Imported')
}

const clear = (page: Page, table: string) =>
  page.evaluate(
    (name) =>
      new Promise<void>((resolve) => {
        const open = indexedDB.open('dnd-codex')
        open.onsuccess = () => {
          const tx = open.result.transaction(name, 'readwrite')
          tx.objectStore(name).clear()
          tx.oncomplete = () => resolve()
        }
      }),
    table,
  )

const titles = async (page: Page, table: string) => (await readRows(page, table)).map((r) => r.title).sort()

test('My characters go out in the backup and come back', async ({ page }) => {
  await openApp(page)
  await putRows(page, 'characters', [character('c1', 'Brannoc')])
  const file = await exportFile(page)
  expect(file.characters).toEqual([character('c1', 'Brannoc')])
  await clear(page, 'characters')
  await importFile(page, file, 'merge')
  expect(await readRows(page, 'characters')).toEqual([character('c1', 'Brannoc')])
  await page.goto('/#/characters')
  await expect(page.getByTestId('lib-row')).toContainText('Brannoc')
})

test('an older backup still restores and leaves My characters alone, even in Replace mode', async ({ page }) => {
  await openApp(page)
  await putRows(page, 'campaigns', [PLAYER_CAMPAIGN])
  const file = await exportFile(page)
  delete file.characters
  await putRows(page, 'characters', [character('c1', 'Keep me')])
  await importFile(page, file, 'replace')
  expect(await titles(page, 'characters')).toEqual(['Keep me'])
  await importFile(page, file, 'merge')
  expect(await titles(page, 'characters')).toEqual(['Keep me'])
})

test('Merge keeps a newer character and Replace takes the file’s copy', async ({ page }) => {
  await openApp(page)
  await putRows(page, 'characters', [character('c1', 'Old name')])
  const file = await exportFile(page)
  await putRows(page, 'characters', [character('c1', 'New name', { updatedAt: LATER }), character('c2', 'Made later')])

  await importFile(page, file, 'merge')
  expect(await titles(page, 'characters')).toEqual(['Made later', 'New name'])

  await importFile(page, file, 'replace')
  expect(await titles(page, 'characters')).toEqual(['Old name'])
})

test('Merge does not copy back a character that has since joined a campaign', async ({ page }) => {
  await openApp(page)
  await putRows(page, 'campaigns', [PLAYER_CAMPAIGN])
  await putRows(page, 'characters', [character('c1', 'Brannoc')])
  const file = await exportFile(page)

  await page.goto('/#/characters')
  await page.getByTestId('lib-row').click()
  await page.getByTestId('lib-campaign').selectOption('camp-1')
  await page.getByTestId('lib-assign-to').click()
  await expect.poll(() => readRows(page, 'characters')).toHaveLength(0)

  await importFile(page, file, 'merge')
  expect(await readRows(page, 'characters')).toHaveLength(0)
  expect(await titles(page, 'playerNotes')).toEqual(['Brannoc'])
})

test('Merge does not copy back a campaign character that has since left its campaign', async ({ page }) => {
  await openApp(page)
  await putRows(page, 'campaigns', [PLAYER_CAMPAIGN])
  await putRows(page, 'images', [{ id: 'img-1', campaignId: 'camp-1', name: 'p', mime: 'image/png', dataUrl: PNG, width: 1, height: 1, bytes: 68, createdAt: T, updatedAt: T }])
  await putRows(page, 'playerNotes', [{ ...character('n1', 'Sela'), campaignId: 'camp-1', section: 'character', date: '', status: '', imageId: 'img-1' }])
  const file = await exportFile(page)

  // What "unassign" leaves behind: the same character, now in My characters.
  await clear(page, 'playerNotes')
  await clear(page, 'images')
  await putRows(page, 'characters', [character('c9', 'Sela')])

  await importFile(page, file, 'merge')
  expect(await titles(page, 'characters')).toEqual(['Sela'])
  expect(await readRows(page, 'playerNotes')).toHaveLength(0)
  expect(await readRows(page, 'images')).toHaveLength(0)
})
