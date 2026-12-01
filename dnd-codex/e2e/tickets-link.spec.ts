import { test, expect } from './fixtures'

// The Tickets link is decided by the server (GET /api/bug-reports?probe=1), not by a
// build-time email (security audit H1). Demo mode and signed-out users never call it.

test('signed-out and demo visitors never call the admin probe and see no Tickets link', async ({ page }) => {
  const probes: string[] = []
  await page.route('**/api/bug-reports*', (route) => {
    probes.push(route.request().url())
    return route.fulfill({ json: { admin: true } })
  })
  await page.goto('/#/')
  await page.waitForTimeout(500)
  await expect(page.getByRole('link', { name: /tickets/i })).toHaveCount(0)
  expect(probes).toEqual([])
})
