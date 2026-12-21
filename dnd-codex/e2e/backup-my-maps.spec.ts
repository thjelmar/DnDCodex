import { readFile } from 'node:fs/promises'
import { test, expect } from './fixtures'
import type { Page } from '@playwright/test'
import { ALICE, PNG, mapRow, openApp, putRows, readRows } from './account-safety'

// T-240: the backup holds My maps and pinned campaigns, old files still restore, and one
// account's maps never come back visible to someone else.

const PINS = { id: '00000000-0000-4000-8000-00000000c1a5', dmId: 'camp-1', updatedAt: '2026-01-01T00:00:00.000Z' }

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

const seed = async (page: Page, id: string, extra: Record<string, unknown> = {}) => {
  await putRows(page, 'myMaps', [mapRow(id, id, extra)])
  await putRows(page, 'myMapImages', [{ id, dataUrl: PNG, thumbUrl: PNG }])
}

const wipe = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        const open = indexedDB.open('dnd-codex')
        open.onsuccess = () => {
          const tx = open.result.transaction(['myMaps', 'myMapImages', 'campaignPins'], 'readwrite')
          for (const s of ['myMaps', 'myMapImages', 'campaignPins']) tx.objectStore(s).clear()
          tx.oncomplete = () => resolve()
        }
      }),
  )

test('My maps and pins go out in the backup and come back', async ({ page }) => {
  await openApp(page)
  await seed(page, 'cave')
  await putRows(page, 'campaignPins', [PINS])
  const file = await exportFile(page)
  expect(file.myMaps).toMatchObject([{ id: 'cave', name: 'cave' }])
  expect(file.myMapImages).toMatchObject([{ id: 'cave', dataUrl: PNG }])
  expect(file.campaignPins).toMatchObject([PINS])
  await wipe(page)
  await importFile(page, file, 'merge')
  expect(await readRows(page, 'myMaps')).toMatchObject([{ id: 'cave' }])
  expect(await readRows(page, 'myMapImages')).toMatchObject([{ id: 'cave', dataUrl: PNG }])
  expect(await readRows(page, 'campaignPins')).toMatchObject([PINS])
  await page.goto('/#/tools/mymaps')
  await expect(page.getByTestId('mymaps-card')).toContainText('cave')
})

test('an older backup still restores and leaves My maps alone, even in Replace mode', async ({ page }) => {
  await openApp(page)
  await seed(page, 'keep-me')
  await putRows(page, 'campaignPins', [PINS])
  const file = await exportFile(page)
  delete file.myMaps
  delete file.myMapImages
  delete file.campaignPins
  await importFile(page, file, 'replace')
  expect(await readRows(page, 'myMaps')).toHaveLength(1)
  expect(await readRows(page, 'myMapImages')).toHaveLength(1)
  expect(await readRows(page, 'campaignPins')).toHaveLength(1)
})

test('another account’s maps are not exported, not erased by Replace, and not shown when restored', async ({ page }) => {
  await openApp(page)
  await page.evaluate((a) => localStorage.setItem('codex.lastUserId', a), ALICE)
  await seed(page, 'alices', { ownerId: ALICE })
  await seed(page, 'loose', { ownerId: null })
  const file = await exportFile(page) // signed out
  expect(file.myMaps.map((m: { id: string }) => m.id)).toEqual(['loose'])
  expect(file.myMapImages.map((m: { id: string }) => m.id)).toEqual(['loose'])
  await expect(page.getByTestId('backup-hidden-maps')).toBeVisible()

  await importFile(page, file, 'replace')
  expect((await readRows(page, 'myMaps')).map((m) => m.id).sort()).toEqual(['alices', 'loose'])

  // A file that carries Alice's map, restored by someone signed out, stays hidden.
  await wipe(page)
  await importFile(page, { ...file, myMaps: [mapRow('from-file', 'from-file', { ownerId: ALICE })], myMapImages: [{ id: 'from-file', dataUrl: PNG, thumbUrl: PNG }] }, 'merge')
  await expect(page.locator('.toast')).toContainText('sign in')
  await page.goto('/#/tools/mymaps')
  await expect(page.getByText(/belongs? to an account you aren't signed in to/)).toBeVisible()
  await expect(page.getByTestId('mymaps-card')).toHaveCount(0)
})
