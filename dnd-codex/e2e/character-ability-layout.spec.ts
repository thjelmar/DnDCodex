import { test, expect } from './fixtures'
import type { Page } from '@playwright/test'

// T-175: in the sheet editor's ability row, the "save +N" label spilled past the right edge of
// its ability box at desktop widths (about 940 px). Each label must sit inside its box, and the
// boxes must not overlap, at desktop and phone widths.

test.describe.configure({ timeout: 90000 })

const DEMO = 'demo-player-campaign-0001'

async function openDemoSheetEditor(page: Page) {
  await page.goto('/#/')
  await page.getByRole('button', { name: 'Try the live demo' }).click()
  await expect(page.locator('.demo-banner')).toBeVisible()
  await page.getByTestId('demo-player-entry').click()
  await expect(page).toHaveURL(new RegExp(`#/player/${DEMO}/session`))
  await page.goto(`/#/player/${DEMO}/characters`)
  await page.getByTestId('char-row').first().click()
  await page.getByRole('button', { name: 'Edit', exact: true }).click()
  await expect(page.locator('.char-ability')).toHaveCount(6)
}

// 940 and 375 are the widths from the report; 460, 980 and 1180 are where the old grid squeezed
// a box to about 200 px, the worst overflow in this app's layout.
for (const width of [940, 375, 460, 980, 1180]) {
  test(`ability boxes hold their save labels at ${width} px`, async ({ page, supabaseRequests }) => {
    await page.setViewportSize({ width, height: 900 })
    await openDemoSheetEditor(page)

    const boxes = await page.locator('.char-ability').evaluateAll((els) => els.map((el) => {
      const r = el.getBoundingClientRect()
      const s = el.querySelector('.char-save span')!.getBoundingClientRect()
      return { box: { l: r.left, r: r.right, t: r.top, b: r.bottom }, save: { l: s.left, r: s.right, t: s.top, b: s.bottom } }
    }))
    for (const [i, { box, save }] of boxes.entries()) {
      expect(save.l, `ability ${i}: save label left edge`).toBeGreaterThanOrEqual(box.l)
      expect(save.r, `ability ${i}: save label right edge`).toBeLessThanOrEqual(box.r)
      expect(save.t, `ability ${i}: save label top edge`).toBeGreaterThanOrEqual(box.t)
      expect(save.b, `ability ${i}: save label bottom edge`).toBeLessThanOrEqual(box.b)
    }
    for (let i = 0; i < boxes.length; i++) {
      for (let j = i + 1; j < boxes.length; j++) {
        const a = boxes[i].box, b = boxes[j].box
        const overlap = a.l < b.r - 0.5 && b.l < a.r - 0.5 && a.t < b.b - 0.5 && b.t < a.b - 0.5
        expect(overlap, `ability boxes ${i} and ${j} overlap`).toBe(false)
      }
    }

    expect(supabaseRequests, 'the demo must not send any request to the Supabase host').toEqual([])
  })
}
