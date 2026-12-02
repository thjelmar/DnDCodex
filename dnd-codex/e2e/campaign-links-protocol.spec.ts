import { test, expect } from './fixtures'
import type { Page } from '@playwright/test'

// Security audit (CampaignLinks): a campaign link that arrives without passing
// the Add link dialog's check, for example from a backup import, must not
// render as a clickable javascript: or data: href. Only http(s) links open.

const LINKS = [
  { id: 'ok', label: 'Character sheet', url: 'https://www.dndbeyond.com/characters/1' },
  { id: 'js', label: 'Evil script', url: 'javascript:window.__pwned=1' },
  { id: 'js2', label: 'Sneaky script', url: ' JaVaScRiPt:window.__pwned=2' },
  { id: 'tab', label: 'Tabbed script', url: 'java\tscript:window.__pwned=3' },
  { id: 'data', label: 'Data page', url: 'data:text/html,<script>parent.__pwned=4</script>' },
]

async function createCampaign(page: Page): Promise<string> {
  await page.goto('/#/')
  await page.getByRole('button', { name: 'Start a campaign' }).click()
  await page.getByPlaceholder('Curse of the Shattered Crown').fill(`E2E Link protocol ${Date.now()}`)
  await page.getByRole('button', { name: 'Create', exact: true }).click()
  await expect(page).toHaveURL(/#\/campaign\/[^/]+/)
  await expect(page.locator('.ov-hero')).toBeVisible()
  return page.url().match(/#\/campaign\/([^/?]+)/)![1]
}

// Writes the links straight into IndexedDB, the way an imported backup lands.
async function storeLinks(page: Page, campaignId: string) {
  await page.evaluate(
    async ([cid, links]) => {
      await new Promise<void>((res, rej) => {
        const r = indexedDB.open('dnd-codex')
        r.onerror = () => rej(r.error)
        r.onsuccess = () => {
          const tx = r.result.transaction('campaigns', 'readwrite')
          const store = tx.objectStore('campaigns')
          const get = store.get(cid)
          get.onsuccess = () => store.put({ ...get.result, externalLinks: links })
          tx.oncomplete = () => {
            r.result.close()
            res()
          }
          tx.onerror = () => rej(tx.error)
        }
      })
    },
    [campaignId, LINKS] as const,
  )
}

test.describe('campaign links only open http(s) URLs', () => {
  test.use({ viewport: { width: 1280, height: 900 } })

  test('a javascript: or data: link renders as plain text, not an href', async ({ page, supabaseRequests }) => {
    const cid = await createCampaign(page)
    await storeLinks(page, cid)
    await page.reload()

    const links = page.locator('.ov-duo .link-chip')
    await expect(links).toHaveCount(LINKS.length)

    // The safe link is a real anchor that opens in a new tab.
    const ok = page.locator('.ov-duo a.link-chip-open', { hasText: 'Character sheet' })
    await expect(ok).toHaveAttribute('href', 'https://www.dndbeyond.com/characters/1')
    await expect(ok).toHaveAttribute('target', '_blank')

    // Every other link is shown by its label but has no anchor or href at all.
    for (const label of ['Evil script', 'Sneaky script', 'Tabbed script', 'Data page']) {
      const chip = links.filter({ hasText: label })
      await expect(chip).toHaveCount(1)
      await expect(chip.locator('a')).toHaveCount(0)
      await expect(chip.locator('.link-chip-blocked')).toBeVisible()
      // Clicking the text does nothing.
      await chip.locator('.link-chip-blocked').click()
    }
    await expect(page.locator('.ov-duo a.link-chip-open')).toHaveCount(1)

    // No href on the page uses a script or data scheme.
    const badHrefs = await page.evaluate(() =>
      Array.from(document.querySelectorAll('a[href]'))
        .map((a) => (a as HTMLAnchorElement).protocol)
        .filter((p) => p !== 'http:' && p !== 'https:' && p !== 'mailto:'),
    )
    expect(badHrefs).toEqual([])
    expect(await page.evaluate(() => (window as unknown as { __pwned?: number }).__pwned)).toBeUndefined()

    // The blocked links can still be edited: the dialog shows the stored value.
    await links.filter({ hasText: 'Evil script' }).getByTitle('Edit link').click()
    await expect(page.getByRole('dialog').locator('input').nth(1)).toHaveValue('javascript:window.__pwned=1')

    expect(supabaseRequests).toEqual([])
  })
})
