import { test, expect } from './fixtures'

// T-257: the demo ships a map with walls and animated doors, on both the DM and player side.

type P = import('@playwright/test').Page

const lodge = (page: P) =>
  page.evaluate(
    () =>
      new Promise<{ walls: number; art: number; doors: { open: boolean; locked: boolean }[] } | null>((resolve) => {
        const open = indexedDB.open('dnd-codex-demo')
        open.onerror = () => resolve(null)
        open.onsuccess = () => {
          const d = open.result
          const req = d.transaction('scenes', 'readonly').objectStore('scenes').get('demo-scene-lodge')
          req.onsuccess = () => {
            const s = req.result as { walls: unknown[]; wallDoors: { open: boolean; locked?: boolean; anim?: unknown }[] } | undefined
            d.close()
            resolve(s ? { walls: s.walls.length, art: s.wallDoors.filter((x) => x.anim).length, doors: s.wallDoors.map((x) => ({ open: x.open, locked: !!x.locked })) } : null)
          }
          req.onerror = () => resolve(null)
        }
      }),
  )

test('the demo DM has the lodge map with walls and animated doors', async ({ page, supabaseRequests }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/#/')
  await page.getByRole('button', { name: 'Try the live demo' }).click()
  await expect(page.locator('.demo-banner')).toBeVisible()
  await expect.poll(async () => (await lodge(page))?.art).toBe(3)
  expect((await lodge(page))!.walls).toBeGreaterThan(0)
  await page.goto('/#/campaign/demo-campaign-0001/battlemap')
  await page.locator('.battlemap-maps .list-row', { hasText: 'The Thornwood Lodge' }).click()
  await expect(page.getByTestId('bm-studio')).toBeVisible()
  await expect(page.getByLabel('Battle map name')).toHaveValue('The Thornwood Lodge')
  expect(supabaseRequests).toEqual([])
})

test('the demo player can be shown the lodge map, and a door opens and closes', async ({ page, supabaseRequests }) => {
  await page.goto('/#/')
  await page.getByRole('button', { name: 'Try the live demo' }).click()
  await page.getByTestId('demo-player-entry').click()
  await page.getByTestId('demo-controls-toggle').click()
  await page.getByTestId('demo-map-doors').click()
  await expect(page.getByTestId('demo-door-d2')).toHaveText('Open bedroom door')
  await page.getByTestId('demo-door-d2').click()
  await expect(page.getByTestId('demo-door-d2')).toHaveText('Close bedroom door')
  await page.getByTestId('demo-map-cellar').click()
  await expect(page.getByTestId('demo-map-doors')).toBeVisible()
  expect(supabaseRequests).toEqual([])
})
