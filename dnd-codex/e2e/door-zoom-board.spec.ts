import { test, expect } from '@playwright/test'

// T-225: the door zoom animates only the map board, never the page around it.

test('opening and leaving a door animates only the map board', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.addInitScript(() => {
    sessionStorage.setItem('codex-demo', '1')
    // Record the target of every script-driven animation (the door zoom) as it runs.
    const seen = new Set<string>()
    ;(window as unknown as { __zoomTargets: Set<string> }).__zoomTargets = seen
    const tick = () => {
      for (const a of document.getAnimations()) {
        if (a instanceof CSSAnimation || a instanceof CSSTransition) continue
        const t = (a.effect as KeyframeEffect | null)?.target as Element | null
        if (t) seen.add(t.classList.contains('tabletop-view') ? 'board' : `${t.tagName}.${t.className}`)
      }
      requestAnimationFrame(tick)
    }
    requestAnimationFrame(tick)
  })
  await page.goto('/#/campaign/demo-campaign-0001/battlemap')
  await page.locator('.battlemap-maps .list-row', { hasText: 'Caldemar' }).click()
  await expect(page.getByTestId('bm-studio')).toBeVisible()

  await page.locator('.tabletop-token', { has: page.locator('title', { hasText: /^Door/ }) }).dblclick()
  await expect(page.getByTestId('door-level')).toHaveText(/Gilded Stag/)
  await expect(page.locator('.door-clip')).toHaveCount(0) // the zoom has finished
  await page.getByTestId('door-leave').click()
  await expect(page.getByTestId('door-trail')).toHaveCount(0)

  const seen = await page.evaluate(() => [...(window as unknown as { __zoomTargets: Set<string> }).__zoomTargets])
  expect(seen).toContain('board') // the zoom did run on the board
  expect(seen.filter((t) => t !== 'board')).toEqual([]) // and on nothing else
  // Nothing is left animating or clipped once the zoom ends.
  await expect(page.locator('.door-clip')).toHaveCount(0)
})
