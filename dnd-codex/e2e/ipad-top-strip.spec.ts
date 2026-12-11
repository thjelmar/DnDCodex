import { test, expect } from './fixtures'

// iPad home-screen app (T-203): on a wide screen there is no top bar, so iOS 26 blurs the top
// edge of the page. A thin opaque fixed strip over the status-bar inset gives iOS a pinned
// header, as the sticky top bar does on a phone (T-163). Chromium cannot run a home-screen app
// or emulate display-mode: standalone, so the test reads the rule from the loaded stylesheet,
// checks the media condition against iPad sizes, and checks the strip stays off in a browser
// tab. It does not cover a real iPad: the owner checks the preview on one.

test('the standalone wide-screen rule pins an opaque, tap-through strip over the status bar', async ({ page }) => {
  await page.goto('/#/')
  await expect(page.locator('.app')).toBeVisible()
  const rule = await page.evaluate(() => {
    for (const sheet of Array.from(document.styleSheets)) {
      for (const r of Array.from(sheet.cssRules)) {
        if (r instanceof CSSMediaRule && r.conditionText.includes('display-mode: standalone') && r.conditionText.includes('821px')) {
          const inner = Array.from(r.cssRules).find((x) => (x as CSSStyleRule).selectorText?.includes('::before')) as CSSStyleRule | undefined
          if (inner) return { cond: r.conditionText, sel: inner.selectorText, s: Object.fromEntries(['position', 'top', 'left', 'right', 'height', 'background-color', 'pointer-events'].map((p) => [p, inner.style.getPropertyValue(p) || inner.style.getPropertyValue('background')])) }
        }
      }
    }
    return null
  })
  expect(rule).not.toBeNull()
  expect(rule!.sel).toContain(':not([data-demo])')
  expect(rule!.s.position).toBe('fixed')
  expect(rule!.s.top).toBe('0px')
  expect(rule!.s.left).toBe('0px')
  expect(rule!.s.right).toBe('0px')
  expect(rule!.s.height).toContain('var(--sat)')
  expect(rule!.s['pointer-events']).toBe('none')
})

for (const [w, h] of [[1180, 820], [1366, 1024], [1024, 768]]) {
  test(`in a browser tab at ${w}x${h} the strip is off`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: h })
    await page.goto('/#/')
    await expect(page.locator('.app')).toBeVisible()
    const c = await page.evaluate(() => getComputedStyle(document.querySelector('.app')!, '::before').content)
    expect(c).toBe('none')
  })
}

test('the media condition matches iPad landscape and portrait-wide sizes (820 wide is the phone-width shell)', async ({ page }) => {
  const cond = '(min-width: 821px) and (not ((pointer: coarse) and (max-height: 500px)))'
  for (const [w, h, want] of [[1180, 820, true], [1366, 1024, true], [820, 1180, false]] as const) {
    await page.setViewportSize({ width: w, height: h })
    expect(await page.evaluate((c) => matchMedia(c).matches, cond)).toBe(want)
  }
})
