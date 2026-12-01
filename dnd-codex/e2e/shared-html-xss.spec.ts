import { test, expect } from './fixtures'
import type { Page } from '@playwright/test'

// Security audit H2: a GM can write any JSON into shared_entities, so the player's browser must not
// run script from it. The shared recap and the player's own journal go through sanitizeHtml.

const PLAYER_CID = 'xss-player'
const LINKED = 'xss-linked'
const TS = '2026-11-30T12:00:00Z'
const PAYLOAD = '<img src=x onerror="window.__xss=\'img\'"><svg onload="window.__xss=\'svg\'"></svg><a href="javascript:window.__xss=\'href\'">bad link</a><script>window.__xss=\'script\'</script>'
const GOOD = '<h2>The Frozen Gate</h2><ul><li><p>Found the key</p></li></ul><p><a href="https://example.com/x" target="_blank" rel="noopener noreferrer">Safe link</a></p>'

async function seed(page: Page) {
  await page.goto('/')
  await page.waitForFunction(async () => (await indexedDB.databases()).some((d) => d.name === 'dnd-codex'))
  await page.evaluate(
    async ([cid, linked, ts, journalBody]) => {
      await new Promise<void>((res, rej) => {
        const r = indexedDB.open('dnd-codex')
        r.onerror = () => rej(r.error)
        r.onsuccess = () => {
          const tx = r.result.transaction(['campaigns', 'playerNotes'], 'readwrite')
          tx.objectStore('campaigns').put({ id: cid, name: 'Player copy', role: 'player', linkedCampaignId: linked, createdAt: ts, updatedAt: ts })
          tx.objectStore('playerNotes').put({
            id: 'j1', campaignId: cid, section: 'journal', title: 'My own entry', date: '2026-11-29', tags: [], status: '',
            body: journalBody, createdAt: ts, updatedAt: ts,
          })
          tx.oncomplete = () => res()
          tx.onerror = () => rej(tx.error)
        }
      })
    },
    [PLAYER_CID, LINKED, TS, GOOD + PAYLOAD],
  )
}

async function mockShared(page: Page) {
  await page.route('**/rest/v1/shared_entities*', (route) =>
    route.fulfill({
      contentType: 'application/json',
      body: JSON.stringify([
        {
          id: 's1', kind: 'session', pushed_at: TS,
          data: { kind: 'session', title: 'Session 7', subtitle: '2026-11-30', sections: [{ key: 'recap', label: 'Recap', html: GOOD + PAYLOAD }] },
        },
        {
          id: 's2', kind: 'note', pushed_at: TS,
          data: { kind: 'note', title: 'Gate note', sections: [{ key: 'body', label: 'Note', html: GOOD + PAYLOAD }] },
        },
      ]),
    }),
  )
}

const xss = (page: Page) => page.evaluate(() => (window as unknown as { __xss?: string }).__xss)

test.describe('shared HTML is sanitized', () => {
  test.use({ viewport: { width: 1280, height: 900 } })

  test('the story page: a hostile DM recap and journal entry stay inert', async ({ page }) => {
    await seed(page)
    await mockShared(page)
    await page.goto(`/#/player/${PLAYER_CID}/story`)

    const heads = page.locator('.recap-head')
    await expect(heads).toHaveCount(2)
    // The timeline opens one entry at a time: open the DM recap, then the player's own entry.
    for (let i = 0; i < 2; i++) {
      const head = heads.nth(i)
      if ((await head.getAttribute('aria-expanded')) !== 'true') await head.click()
      const b = page.locator('.recap-body .rte-content')
      await expect(b).toHaveCount(1)
      await expect(b.locator('h2')).toHaveText('The Frozen Gate')
      await expect(b.locator('li')).toHaveText('Found the key')
      await expect(b.getByRole('link', { name: 'Safe link' })).toHaveAttribute('href', 'https://example.com/x')
      await expect(b.locator('script, svg, iframe')).toHaveCount(0)
      await expect(b.locator('[onerror], [onload]')).toHaveCount(0)
      await expect(b.locator('a[href^="javascript"]')).toHaveCount(0)
    }
    await page.waitForTimeout(300)
    expect(await xss(page)).toBeUndefined()
  })

  test('a shared note opened on the notes page stays inert', async ({ page }) => {
    await seed(page)
    await mockShared(page)
    await page.goto(`/#/player/${PLAYER_CID}`)
    await page.locator('.nb-item').filter({ hasText: 'Gate note' }).click()
    const body = page.locator('.shared-section .rte-content').first()
    await expect(body.locator('h2')).toHaveText('The Frozen Gate')
    await expect(body.locator('script, svg, iframe, [onerror], [onload]')).toHaveCount(0)
    await page.waitForTimeout(300)
    expect(await xss(page)).toBeUndefined()
  })
})
