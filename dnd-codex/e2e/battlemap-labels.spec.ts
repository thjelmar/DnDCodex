import { test, expect } from './fixtures'
import type { Page } from '@playwright/test'

// T-143: the battle map's rail tools and top-bar buttons each say what they do in a short word,
// not an icon alone. Demo data only.

const DM = '/#/campaign/demo-campaign-0001/battlemap'
const PLAYER = '/#/player/demo-player-campaign-0001/session'

async function open(page: Page, url: string, size: { width: number; height: number }) {
  await page.setViewportSize(size)
  await page.addInitScript(() => sessionStorage.setItem('codex-demo', '1'))
  await page.goto(url)
  if (url === DM) await page.locator('.battlemap-maps .list-row', { hasText: 'The Gilded Stag — Brawl' }).click()
  await expect(page.locator('.tabletop-view')).toBeVisible()
}

/** Every visible rail tool shows a label and is at least 40 px tall and wide. */
async function expectLabeled(page: Page, rail: string) {
  const bad = await page.evaluate((sel) => {
    const out: string[] = []
    const tools = Array.from(document.querySelectorAll<HTMLElement>(`${sel} .bm-tool`)).filter((b) => b.getBoundingClientRect().width > 0)
    if (tools.length < 4) out.push(`only ${tools.length} tools`)
    for (const b of tools) {
      const r = b.getBoundingClientRect()
      const l = b.querySelector('.bm-tool-lbl') as HTMLElement | null
      const name = b.getAttribute('aria-label') ?? b.className
      if (!l || !l.textContent?.trim()) out.push(`${name}: no label`)
      else if (l.getBoundingClientRect().right > r.right + 0.5 || l.getBoundingClientRect().left < r.left - 0.5) out.push(`${name}: label wider than the button`)
      if (r.width < 39.5 || r.height < 39.5) out.push(`${name}: ${Math.round(r.width)}x${Math.round(r.height)}`)
    }
    return out
  }, rail)
  expect(bad).toEqual([])
}

for (const [name, size] of [
  ['desktop', { width: 1280, height: 800 }],
  ['phone', { width: 390, height: 844 }],
  ['phone landscape', { width: 844, height: 390 }],
] as const) {
  test(`DM rail tools carry labels, ${name}`, async ({ page }) => {
    await open(page, DM, size)
    await expectLabeled(page, '.bm-rail')
    await expect(page.getByTestId('tool-select')).toContainText('Select')
    await expect(page.getByTestId('tool-measure')).toContainText('Measure')
  })
}

test('top-bar buttons are labeled', async ({ page }) => {
  await open(page, DM, { width: 1280, height: 800 })
  for (const n of ['Undo', 'Redo', 'Panel', 'More']) await expect(page.locator('.bm-top .bm-sq-lbl', { hasText: n })).toBeVisible()
})

test('player rail tools carry labels', async ({ page }) => {
  await open(page, PLAYER, { width: 1440, height: 900 })
  await expectLabeled(page, '.player-live-bar')
})
