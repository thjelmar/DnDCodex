import { test, expect } from './fixtures'

// iPad home-screen app (T-203): on a wide screen there is no top bar, and iOS 26 blurs a fade
// under the status bar. The sidebar logo and the page heading must start below the status-bar
// inset plus a fade allowance. Chromium cannot run a home-screen app or emulate
// display-mode: standalone, so the test reads the rule from the loaded stylesheet, checks the
// media condition against iPad sizes, and checks the browser-tab layout is unchanged. It does not
// cover a real iPad: the owner checks the preview on one.

test('the standalone wide-screen rule pads the sidebar and the page below the status bar', async ({ page }) => {
  await page.goto('/#/')
  await expect(page.locator('.app')).toBeVisible()
  const rules = await page.evaluate(() => {
    const out: Record<string, string> = {}
    for (const sheet of Array.from(document.styleSheets)) {
      for (const r of Array.from(sheet.cssRules)) {
        if (r instanceof CSSMediaRule && r.conditionText.includes('display-mode: standalone') && r.conditionText.includes('821px')) {
          for (const x of Array.from(r.cssRules)) {
            const st = x as CSSStyleRule
            if (st.selectorText) out[st.selectorText] = st.style.getPropertyValue('padding-top')
          }
        }
      }
    }
    return out
  })
  const side = Object.entries(rules).find(([k]) => k.includes('.sidebar'))
  const content = Object.entries(rules).find(([k]) => k.includes('.content'))
  expect(side?.[0]).toContain(':not([data-demo])')
  expect(side?.[1]).toContain('var(--sat)')
  expect(side?.[1]).toContain('var(--tb-fade)')
  expect(content?.[1]).toContain('var(--sat)')
  expect(content?.[1]).toContain('var(--tb-fade)')
  expect(Object.keys(rules).some((k) => k.includes('::before'))).toBe(false)
})

for (const [w, h] of [[1180, 820], [1366, 1024], [1024, 768]]) {
  test(`in a browser tab at ${w}x${h} the sidebar and page padding are unchanged`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: h })
    await page.goto('/#/')
    await expect(page.locator('.app')).toBeVisible()
    const p = await page.evaluate(() => ({
      side: getComputedStyle(document.querySelector('.sidebar')!).paddingTop,
      content: getComputedStyle(document.querySelector('.content')!).paddingTop,
      before: getComputedStyle(document.querySelector('.app')!, '::before').content,
    }))
    expect(p).toEqual({ side: '18px', content: '28px', before: 'none' })
  })
}

test('the media condition matches iPad landscape sizes but not the 820px portrait phone shell', async ({ page }) => {
  const cond = '(min-width: 821px) and (not ((pointer: coarse) and (max-height: 500px)))'
  for (const [w, h, want] of [[1180, 820, true], [1366, 1024, true], [820, 1180, false]] as const) {
    await page.setViewportSize({ width: w, height: h })
    expect(await page.evaluate((c) => matchMedia(c).matches, cond)).toBe(want)
  }
})
