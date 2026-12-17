import { test, expect } from './fixtures'
import type { Page } from '@playwright/test'

// T-253: players see animated door art on the live board, closed or open as the DM left it, and the
// door swings live when the DM changes it. The scene row comes from a mocked backend.

const LINKED = '8f1c0b7e-0000-4000-8000-00000000b253'
const LOCAL = 'player-camp-t253'
const ME = '11111111-1111-4111-8111-111111111111'
const STORAGE_KEY = 'sb-e2e-placeholder-auth-token'
const user = { id: ME, aud: 'authenticated', role: 'authenticated', email: 'player@example.test', app_metadata: {}, user_metadata: {}, created_at: '2026-01-01T00:00:00Z' }
const session = { access_token: 'e2e-token-0', refresh_token: 'e2e-token-0-refresh', token_type: 'bearer', expires_in: 36000, expires_at: Math.floor(Date.now() / 1000) + 36000, user }
const PIC = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=='
const anim = { img: PIC, origin: [2, 1], axisX: [2, 0], axisY: [0, 0.4], hinge: 'a', swing: 90, dir: 1, ms: 300 }

async function setUp(page: Page, doors: unknown) {
  await page.addInitScript(([key, s]) => {
    if (!sessionStorage.getItem('t253-seeded')) {
      localStorage.setItem(key, JSON.stringify(s))
      sessionStorage.setItem('t253-seeded', '1')
    }
  }, [STORAGE_KEY, session] as const)
  await page.goto('/')
  await page.waitForFunction(async () => (await indexedDB.databases()).some((d) => d.name === 'dnd-codex'))
  await page.evaluate(async ([cid, linked]) => {
    await new Promise<void>((res, rej) => {
      const r = indexedDB.open('dnd-codex')
      r.onerror = () => rej(r.error)
      r.onsuccess = () => {
        const tx = r.result.transaction(['campaigns'], 'readwrite')
        const t = '2026-01-01T00:00:00Z'
        tx.objectStore('campaigns').put({ id: cid, name: 'Player copy', role: 'player', linkedCampaignId: linked, createdAt: t, updatedAt: t })
        tx.oncomplete = () => res()
        tx.onerror = () => rej(tx.error)
      }
    })
  }, [LOCAL, LINKED])
  const json = (body: unknown) => ({ contentType: 'application/json', body: JSON.stringify(body) })
  await page.route('**/rest/v1/live_sessions*', (r) =>
    r.fulfill(json({ campaign_id: LINKED, session_id: null, title: 'Test session', session_date: '', started_at: new Date().toISOString(), discord_voice: null })),
  )
  await page.route('**/rest/v1/shared_scenes?*', (r) =>
    r.fulfill(json({ campaign_id: LINKED, scene_id: 'scene-1', name: 'Dungeon', width: 800, height: 600, grid: { cellPx: 50, offsetX: 0, offsetY: 0, show: true, color: '#000000' }, map_image_id: null, map_path: null, fog: null, templates: null, doors })),
  )
  await page.route('**/rest/v1/shared_scene_tokens*', (r) => r.fulfill(json([])))
  await page.route('**/auth/v1/user', (r) => r.fulfill(json(user)))
}

test('a player sees closed and open door art, and no click target', async ({ page }) => {
  await setUp(page, [
    { id: 'd1', a: [2, 1], b: [4, 1], open: false, anim },
    { id: 'd2', a: [6, 1], b: [8, 1], open: true, anim: { ...anim, origin: [6, 1] } },
  ])
  await page.goto(`/#/player/${LOCAL}/session`)
  const art = page.getByTestId('door-art')
  await expect(art).toHaveCount(2)
  await expect(page.getByTestId('door-picture').nth(0)).toHaveAttribute('data-progress', '0.00')
  await expect(page.getByTestId('door-picture').nth(1)).toHaveAttribute('data-progress', '1.00')
  // Players can't toggle a door, and see no wall markers.
  await expect(art.first()).not.toHaveAttribute('role', 'button')
  await expect(page.getByTestId('walls-overlay')).toHaveCount(0)
  await expect(page.getByTestId('overlay-door')).toHaveCount(0)
})

test('a scene with no doors draws no door art', async ({ page }) => {
  await setUp(page, null)
  await page.goto(`/#/player/${LOCAL}/session`)
  await expect(page.getByTestId('pl-zoom')).toBeVisible()
  await expect(page.getByTestId('door-art')).toHaveCount(0)
})
