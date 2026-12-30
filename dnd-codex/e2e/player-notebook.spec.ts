import { test, expect } from './fixtures'
import type { Page } from '@playwright/test'

// The player's notebook on the campaign Notes page (T-124): a searchable list, the open entry beside
// it (full screen with a back button on a phone), links and backlinks, and typed note cards.

test.describe.configure({ timeout: 90000 })

const CID = 'nb-camp'
const T = '2026-11-27T12:00:00Z'
const note = (o: Record<string, unknown>) => ({ tags: [], date: '', status: '', body: '', createdAt: T, updatedAt: T, campaignId: CID, ...o })

async function seed(page: Page) {
  await page.goto('/')
  await page.waitForFunction(async () => (await indexedDB.databases()).some((d) => d.name === 'dnd-codex'))
  await page.evaluate(
    async ([cid, t]) => {
      const mk = (o: Record<string, unknown>) => ({ tags: [], date: '', status: '', body: '', createdAt: t, updatedAt: t, campaignId: cid, ...o })
      const rows = [
        mk({
          id: 'n-journal', section: 'journal', title: 'Session 7: The Frozen Gate', date: '2026-11-27', tags: ['ice-gate'],
          body: '<p>We reached the gate. <a data-wikilink="Captain Mira" class="wikilink">Captain Mira</a> told us the east wing is sealed.</p>' +
            '<div data-note-card="loot" data-round="3">Frost-rune key</div><div data-note-card="ask">Who ordered the seal?</div>',
        }),
        mk({ id: 'n-mira', section: 'people', title: 'Captain Mira', body: '<p>Gate warden. Owes us a favor.</p>' }),
        mk({ id: 'n-quest', section: 'quests', title: 'Find the missing caravan', status: 'active', body: '<p>Last seen on the Salt Road.</p>' }),
      ]
      await new Promise<void>((res, rej) => {
        const r = indexedDB.open('dnd-codex')
        r.onerror = () => rej(r.error)
        r.onsuccess = () => {
          const tx = r.result.transaction(['campaigns', 'playerNotes'], 'readwrite')
          tx.objectStore('campaigns').put({ id: cid, name: 'Frozen City', role: 'player', createdAt: t, updatedAt: t })
          for (const n of rows) tx.objectStore('playerNotes').put(n)
          tx.oncomplete = () => res()
          tx.onerror = () => rej(tx.error)
        }
      })
    },
    [CID, T],
  )
  await page.goto(`/#/player/${CID}`)
  await expect(page.getByTestId('notebook')).toBeVisible()
}
void note

const items = (page: Page) => page.getByTestId('nb-item')

test.describe('desktop', { tag: '@not-phone' }, () => {
  test.use({ viewport: { width: 1440, height: 900 } })

  test('the list groups entries, searches by name, filters by section', async ({ page }) => {
    await seed(page)
    await expect(items(page)).toHaveCount(3)
    await expect(page.getByTestId('nb-group-journal')).toContainText('Session 7: The Frozen Gate')
    // A live note shows its card counts instead of its first words.
    await expect(page.getByTestId('nb-group-journal')).toContainText('1 Loot · 1 Ask DM')
    await expect(page.getByTestId('nb-empty')).toBeVisible()

    await page.getByTestId('nb-search').fill('caravan')
    await expect(items(page)).toHaveCount(1)
    await expect(items(page)).toContainText('Find the missing caravan')
    // A leading @ is ignored, so "@mira" finds the NPC and the session that mentions her.
    await page.getByTestId('nb-search').fill('@mira')
    await expect(items(page)).toHaveCount(2)
    await page.getByTestId('nb-search').fill('zzz')
    await expect(page.getByTestId('nb-none')).toContainText('No notes match')

    await page.getByTestId('nb-search').fill('')
    await page.getByRole('button', { name: /^Quests/ }).click()
    await expect(items(page)).toHaveCount(1)
    await expect(page.getByRole('button', { name: /^Quests/ })).toHaveAttribute('aria-pressed', 'true')
    await page.getByRole('button', { name: /^Quests/ }).click()
    await expect(items(page)).toHaveCount(3)
    await expect(page.getByRole('button', { name: /^All/ })).toHaveAttribute('aria-pressed', 'true')
  })

  test('open an entry: typed cards, labeled toolbar, links and backlinks', async ({ page }) => {
    await seed(page)
    await items(page).filter({ hasText: 'Session 7' }).click()
    const entry = page.getByTestId('nb-entry')
    await expect(entry.getByLabel('Title')).toHaveValue('Session 7: The Frozen Gate')
    await expect(entry.locator('.note-card.nc-loot')).toHaveAttribute('data-label', 'Loot · Round 3')
    await expect(entry.locator('.note-card.nc-ask')).toHaveAttribute('data-label', 'Ask DM')
    await expect(entry.getByRole('toolbar', { name: 'Formatting' }).getByRole('button', { name: 'Link' })).toBeVisible()
    await expect(entry.locator('[title^="Spoiler"]')).toHaveCount(0)

    const side = page.getByTestId('nb-side')
    await expect(side.getByRole('button', { name: 'Captain Mira' })).toBeVisible()
    await side.getByRole('button', { name: 'Captain Mira' }).click()
    await expect(page.getByTestId('nb-entry').getByLabel('Title')).toHaveValue('Captain Mira')
    // Mira's page lists the session that links to her.
    await expect(page.getByTestId('nb-side').getByRole('button', { name: 'Session 7: The Frozen Gate' })).toBeVisible()
  })

  test('New adds an entry, it autosaves, survives a reload, and can be deleted', async ({ page }) => {
    await seed(page)
    await page.getByTestId('nb-new').click()
    await page.getByTestId('nb-new-quests').click()
    const entry = page.getByTestId('nb-entry')
    await entry.getByLabel('Title').fill('Free the ferryman')
    await entry.locator('.ProseMirror').click()
    await page.keyboard.type('He is held at the east dock.')
    await expect(page.getByTestId('notes-status')).toContainText('Saved')
    await entry.getByLabel('Status').selectOption('completed')
    await expect(page.getByTestId('notes-status')).toContainText('Saved')

    await page.reload()
    await expect(items(page)).toHaveCount(4)
    await items(page).filter({ hasText: 'Free the ferryman' }).click()
    await expect(page.getByTestId('nb-entry').locator('.ProseMirror')).toContainText('He is held at the east dock.')
    await expect(page.getByTestId('nb-entry').getByLabel('Status')).toHaveValue('completed')

    await page.getByTestId('nb-entry').getByRole('button', { name: 'Delete' }).click()
    await page.getByRole('dialog').getByRole('button', { name: 'Delete' }).click()
    await expect(items(page)).toHaveCount(3)
    await expect(page.getByTestId('nb-empty')).toBeVisible()
  })

  test('?sel= opens that entry (the live Notes tab links here)', async ({ page }) => {
    await seed(page)
    await page.goto(`/#/player/${CID}?sel=n-mira`)
    await expect(page.getByTestId('nb-entry').getByLabel('Title')).toHaveValue('Captain Mira')
  })
})

test.describe('phone', () => {
  test.use({ viewport: { width: 390, height: 780 } })

  test('list first, then the entry full screen with a back button', async ({ page }) => {
    await seed(page)
    await expect(items(page)).toHaveCount(3)
    await expect(page.getByTestId('nb-empty')).toBeHidden()
    await items(page).filter({ hasText: 'Find the missing caravan' }).click()
    await expect(page.getByTestId('nb-entry')).toBeVisible()
    await expect(items(page).first()).toBeHidden()
    // Typing works and the toolbar buttons are icon-only but named.
    await page.getByTestId('nb-entry').locator('.ProseMirror').click()
    await page.keyboard.type(' Reward: 200 gp.')
    await expect(page.getByRole('toolbar', { name: 'Formatting' }).getByRole('button', { name: 'Bold' })).toBeVisible()
    await expect(page.getByTestId('notes-status')).toContainText('Saved')
    const box = await page.getByTestId('notebook').boundingBox()
    expect(box && box.x >= 0 && box.x + box.width <= 390, 'the notebook fits the phone width').toBe(true)

    await page.getByRole('button', { name: 'Back to notes' }).click()
    await expect(items(page)).toHaveCount(3)
    await expect(page.getByTestId('nb-entry')).toBeHidden()
  })
})

test.describe('filter tabs stay on one line', () => {
  const sizes = [
    [1280, 800],
    [1024, 768],
    [768, 1024],
    [390, 780],
    [844, 390],
  ]
  for (const [w, h] of sizes) {
    for (const withNote of w >= 900 ? [false, true] : [false]) {
      test(`${w}x${h}${withNote ? ' with a note open' : ''}`, { tag: w === 390 || h === 390 ? [] : '@not-phone' }, async ({ page }) => {
        await page.setViewportSize({ width: w, height: h })
        await seed(page)
        if (withNote && w > 640) await items(page).first().click()
        const tabs = page.locator('.nb-chip')
        expect(await tabs.count()).toBeGreaterThan(1)
        const rects = await tabs.evaluateAll((els) => els.map((e) => e.getBoundingClientRect()))
        expect(new Set(rects.map((r) => Math.round(r.top))).size, 'all tabs share one row').toBe(1)
        const row = await page.locator('.nb-chips').evaluate((e) => e.getBoundingClientRect().height)
        expect(row, 'the row is one tab tall').toBeLessThanOrEqual(rects[0].height + 2)
        expect(rects[0].height, 'touch target height').toBeGreaterThanOrEqual(40)
        const rowBox = await page.locator('.nb-chips').evaluate((e) => ({ r: e.getBoundingClientRect().right, sw: e.scrollWidth, cw: e.clientWidth }))
        expect(rowBox.sw, 'no scrolling: every tab fits').toBeLessThanOrEqual(rowBox.cw)
        expect(rects[rects.length - 1].right, 'the last tab is fully visible').toBeLessThanOrEqual(rowBox.r)
        const labels = (await tabs.allInnerTexts()).map((t) => t.replace(/\s*\d+$/, '').trim())
        expect(labels).toEqual(['All', 'Journal', 'Quests', 'People', 'Loose'])
        const box = await page.getByTestId('notebook').boundingBox()
        expect(box && box.x + box.width <= w, 'no horizontal page overflow').toBe(true)
      })
    }
  }
})

test.describe('the open note keeps its list position', { tag: '@not-phone' }, () => {
  test.use({ viewport: { width: 1440, height: 900 } })

  test('typing and autosave do not move it; closing re-sorts', async ({ page }) => {
    await seed(page)
    await page.getByTestId('nb-new').click()
    await page.getByTestId('nb-new-quests').click()
    await page.getByTestId('nb-entry').getByLabel('Title').fill('Zeta quest')
    await expect(page.getByTestId('notes-status')).toContainText('Saved')
    const quests = page.getByTestId('nb-group-quests').getByTestId('nb-item')
    await expect(quests).toHaveCount(2)
    await quests.filter({ hasText: 'Find the missing caravan' }).click()
    const caravan = () => page.getByTestId('nb-group-quests').getByTestId('nb-item').nth(1)
    await expect(caravan()).toContainText('Find the missing caravan')
    await page.getByTestId('nb-entry').locator('.ProseMirror').click()
    await page.keyboard.type(' More news.')
    await expect(page.getByTestId('notes-status')).toContainText('Saved')
    await page.waitForTimeout(600)
    await expect(caravan(), 'still second after the autosave').toContainText('Find the missing caravan')
    // Opening the other note releases the first, so it re-sorts to the top.
    await page.getByTestId('nb-group-quests').getByTestId('nb-item').first().click()
    await expect(page.getByTestId('nb-group-quests').getByTestId('nb-item').first()).toContainText('Find the missing caravan')
  })
})

test.describe('new entry on a short screen', { tag: '@not-phone' }, () => {
  test.use({ viewport: { width: 1280, height: 640 } })

  test('New scrolls the notebook into view so the body editor is visible', async ({ page }) => {
    await seed(page)
    await page.getByTestId('nb-new').scrollIntoViewIfNeeded()
    await page.getByTestId('nb-new').click()
    await page.getByTestId('nb-new-journal').click()
    const body = page.getByTestId('nb-entry').locator('.ProseMirror')
    await expect(body).toBeInViewport({ ratio: 0.5 })
  })
})
