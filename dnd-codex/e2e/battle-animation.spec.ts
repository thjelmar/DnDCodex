import { test, expect } from './fixtures'
import type { Page } from '@playwright/test'

// T-250: token glide, torch flicker, fades, reduced motion and "Reduce effects for everyone".

async function setup(page: Page) {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/#/')
  await page.getByRole('button', { name: 'Start a campaign' }).click()
  await page.getByPlaceholder('Curse of the Shattered Crown').fill(`Motion ${Date.now()}`)
  await page.getByRole('button', { name: 'Create', exact: true }).click()
  await expect(page).toHaveURL(/#\/campaign\/[^/]+/)
  const cid = new URL(page.url()).hash.split('/')[2]
  await page.goto(`/#/campaign/${cid}/battlemap`)
  await page.evaluate(async (campaignId) => {
    const { db } = await import(/* @vite-ignore */ '/src/db/db.ts')
    const now = Date.now()
    await db.scenes.add({
      id: 'motion', campaignId, name: 'Hall', createdAt: now, updatedAt: now, imageId: null, width: 800, height: 600, walls: [{ id: "w", a: [14, 0], b: [14, 12] }],
      grid: { cellPx: 50, offsetX: 0, offsetY: 0, show: true, color: '#888888', light: 'dark', darkness: 1, lighting: true },
      tokens: [{ id: 'v', label: 'Vara', color: '#14b8a6', col: 2, row: 3, size: 1, kind: 'character', light: { brightFt: 20, dimFt: 40, color: '#ffb35c', flicker: true } }],
    })
  }, cid)
  await page.reload()
  await page.locator('.battlemap-maps .list-row', { hasText: 'Hall' }).click()
  await expect(page.getByTestId('bm-studio')).toBeVisible()
}

const vara = (page: Page) => page.locator('.tabletop-token', { has: page.locator('title', { hasText: /^Vara$/ }) })
const glide = (page: Page) => vara(page).evaluate((el) => (el as SVGElement).style.transition)
const openMapPanel = (page: Page) => page.getByRole('tab', { name: 'Map', exact: true }).click()

test('a move glides, but the DM drag is instant', async ({ page }) => {
  await setup(page)
  expect(await glide(page)).toContain('220ms')
  const box = (await vara(page).locator('circle').first().boundingBox())!
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
  await page.mouse.down()
  await page.mouse.move(box.x + box.width * 3, box.y + box.height / 2, { steps: 4 })
  expect(await glide(page)).toBe('')
  await page.mouse.up()
  expect(await glide(page)).toContain('220ms')
})

test('a torch flickers, and newly revealed cells and the changed light fade in', async ({ page }) => {
  await setup(page)
  await expect(page.getByTestId('flame')).toHaveCount(1)
  const radius = () => page.getByTestId('flame').getAttribute('r')
  const first = await radius()
  await expect.poll(radius).not.toBe(first)
  await page.getByTestId('tool-fog').click()
  await page.getByTestId('fog-auto').check()
  // Vara walks: the squares newly lit and seen arrive behind a passing veil, the light mixes over.
  await vara(page).click()
  const sawFade = page.waitForSelector('[data-testid="lighting-fading"]', { state: 'attached' })
  const sawVeil = page.waitForSelector('[data-testid="fog-fresh"]', { state: 'attached' })
  await page.locator('.tabletop-view').press('ArrowRight')
  await Promise.all([sawFade, sawVeil])
  await expect(page.getByTestId('lighting-fading')).toHaveCount(0)
  await expect(page.getByTestId('fog-fresh')).toHaveCount(0)
})

test('reduced motion turns glide and flicker off', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await setup(page)
  await expect(page.getByTestId('lighting-layer')).toBeAttached()
  expect(await glide(page)).toBe('')
  await expect(page.getByTestId('flicker-layer')).toHaveCount(0)
})

test('"Reduce effects for everyone" stops the motion and is kept with the campaign', async ({ page }) => {
  await setup(page)
  await expect(page.getByTestId('flicker-layer')).toHaveCount(1)
  await openMapPanel(page)
  await page.getByTestId('reduce-effects').check()
  await expect(page.getByTestId('flicker-layer')).toHaveCount(0)
  expect(await glide(page)).toBe('')
  await expect.poll(() => page.evaluate(async () => {
    const { db } = await import(/* @vite-ignore */ '/src/db/db.ts')
    return (await db.campaigns.toArray())[0].reduceEffects
  })).toBe(true)
})

test('the demo player sees flames, and reduced motion stills them', async ({ page, supabaseRequests }) => {
  await page.goto('/#/')
  await page.getByRole('button', { name: 'Try the live demo' }).click()
  await page.getByTestId('demo-player-entry').click()
  await page.getByTestId('demo-controls-toggle').click()
  await page.getByTestId('demo-map-doors').click()
  await page.getByTestId('demo-lighting').click()
  await expect(page.getByTestId('flame').first()).toBeAttached()
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await expect(page.getByTestId('flicker-layer')).toHaveCount(0)
  expect(supabaseRequests).toEqual([])
})
