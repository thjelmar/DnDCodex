import { readFile } from 'node:fs/promises'
import { test, expect } from './fixtures'
import type { Page } from '@playwright/test'
import { openApp, putRows, readRows } from './account-safety'

// T-313: the backup holds Daily Duel history and the Overview layout, old files still
// restore, and a Merge never rolls either of them back.

const T = '2026-01-01T00:00:00.000Z'
const LATER = '2026-06-01T00:00:00.000Z'
const LAYOUT_ID = '0b6f2f5e-7a1c-4c3e-9d52-6f1a8e4c0001'

function duel(day: string, outcome: 'won' | 'lost', updatedAt = T) {
  return {
    day, tier: 'standard', heroId: 'h', foeId: 'f', outcome, rounds: 3,
    heroHpLeft: 1, heroHpMax: 10, dealt: 9, taken: 9, grid: '', updatedAt,
  }
}

function layout(cardId: string, updatedAt = T) {
  return { id: LAYOUT_ID, version: 1, cards: [{ id: cardId, span: 12 }], hidden: [], knownIds: [cardId], updatedAt }
}

async function exportFile(page: Page) {
  await page.goto('/#/backup')
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Download JSON backup' }).click()
  return JSON.parse(await readFile(await (await download).path(), 'utf8'))
}

async function importFile(page: Page, data: unknown, mode: 'merge' | 'replace') {
  await page.goto('/')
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

test('Daily Duel history and the Overview layout go out in the backup and come back', async ({ page }) => {
  await openApp(page)
  await putRows(page, 'duelHistory', [duel('2026-03-01', 'won')])
  await putRows(page, 'overviewLayout', [layout('recent-sessions')])
  const file = await exportFile(page)
  expect(file.duelHistory).toEqual([duel('2026-03-01', 'won')])
  expect(file.overviewLayout).toEqual([layout('recent-sessions')])
  await clear(page, 'duelHistory')
  await clear(page, 'overviewLayout')
  await importFile(page, file, 'merge')
  expect(await readRows(page, 'duelHistory')).toEqual([duel('2026-03-01', 'won')])
  expect(await readRows(page, 'overviewLayout')).toEqual([layout('recent-sessions')])
})

test('an older backup still restores and leaves both alone, even in Replace mode', async ({ page }) => {
  await openApp(page)
  const file = await exportFile(page)
  delete file.duelHistory
  delete file.overviewLayout
  await putRows(page, 'duelHistory', [duel('2026-03-01', 'won')])
  await putRows(page, 'overviewLayout', [layout('recent-sessions')])
  for (const mode of ['replace', 'merge'] as const) {
    await importFile(page, file, mode)
    expect(await readRows(page, 'duelHistory')).toEqual([duel('2026-03-01', 'won')])
    expect(await readRows(page, 'overviewLayout')).toEqual([layout('recent-sessions')])
  }
})

test('Merge keeps what this device has, and Replace takes the file’s copy', async ({ page }) => {
  await openApp(page)
  await putRows(page, 'duelHistory', [duel('2026-03-01', 'lost', LATER), duel('2026-03-02', 'won')])
  await putRows(page, 'overviewLayout', [layout('recent-sessions')])
  const file = await exportFile(page)

  // A finished day's first result stands, whichever copy is newer; a newer layout stays.
  await clear(page, 'duelHistory')
  await putRows(page, 'duelHistory', [duel('2026-03-01', 'won'), duel('2026-03-03', 'won')])
  await putRows(page, 'overviewLayout', [layout('npcs', LATER)])

  await importFile(page, file, 'merge')
  expect(await readRows(page, 'duelHistory')).toEqual([duel('2026-03-01', 'won'), duel('2026-03-02', 'won'), duel('2026-03-03', 'won')])
  expect(await readRows(page, 'overviewLayout')).toEqual([layout('npcs', LATER)])

  await importFile(page, file, 'replace')
  expect(await readRows(page, 'duelHistory')).toEqual([duel('2026-03-01', 'lost', LATER), duel('2026-03-02', 'won')])
  expect(await readRows(page, 'overviewLayout')).toEqual([layout('recent-sessions')])
})

test('Merge takes a newer layout from the file', async ({ page }) => {
  await openApp(page)
  await putRows(page, 'overviewLayout', [layout('recent-sessions', LATER)])
  const file = await exportFile(page)
  await putRows(page, 'overviewLayout', [layout('npcs')])
  await importFile(page, file, 'merge')
  expect(await readRows(page, 'overviewLayout')).toEqual([layout('recent-sessions', LATER)])
})

test('Replace goes back to the default layout when the file had none saved', async ({ page }) => {
  await openApp(page)
  const file = await exportFile(page)
  expect(file.overviewLayout).toEqual([])
  await putRows(page, 'overviewLayout', [layout('npcs')])
  await importFile(page, file, 'replace')
  expect(await readRows(page, 'overviewLayout')).toEqual([])
})
