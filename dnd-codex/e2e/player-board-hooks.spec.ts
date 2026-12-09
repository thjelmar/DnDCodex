import { test, expect } from './fixtures'
import type { Page } from '@playwright/test'

// T-176: the player's screen crashed ("Something went wrong", React error #300) when the DM revealed
// enemies while gathering initiative. The live board called a hook (usePings) after its early
// "Loading…" return, so any render that went back to loading (a refreshed auth token re-runs the
// live-scene subscription) ran fewer hooks than the render before. This drives the player through
// gathering, enemies revealed, and combat started, with a token refresh at each step.

const LINKED = '8f1c0b7e-0000-4000-8000-00000000b176'
const LOCAL = 'player-camp-t176'
const ME = '11111111-1111-4111-8111-111111111111'
const STORAGE_KEY = 'sb-e2e-placeholder-auth-token'

const user = { id: ME, aud: 'authenticated', role: 'authenticated', email: 'player@example.test', app_metadata: {}, user_metadata: {}, created_at: '2026-01-01T00:00:00Z' }
const session = (token: string, expiresIn: number) => ({
  access_token: token, refresh_token: `${token}-refresh`, token_type: 'bearer',
  expires_in: expiresIn, expires_at: Math.floor(Date.now() / 1000) + expiresIn, user,
})

const row = (o: Record<string, unknown>) => ({
  campaign_id: LINKED, controlled_by: null, source: 'dm', kind: 'enemy', initiative: 10, sort_order: 0,
  hp: null, max_hp: null, health_marker: null, conditions: [], group_count: null, ...o,
})
const brann = row({ id: 'brann', name: 'Brann', kind: 'pc', initiative: 14, sort_order: 0, hp: 38, max_hp: 38, source: 'player', controlled_by: ME })
const enemies = ['Goblin 1', 'Goblin 2', 'Goblin 3', 'Wolf', 'Boss'].map((name, i) => row({ id: `e${i}`, name, initiative: 18 - i, sort_order: i + 1 }))

type State = { phase: 'gathering' | 'active'; rows: Record<string, unknown>[]; refreshes: number }

async function setUp(page: Page, state: State) {
  await page.addInitScript(([key, s]) => {
    if (!sessionStorage.getItem('t176-seeded')) {
      localStorage.setItem(key, JSON.stringify(s))
      sessionStorage.setItem('t176-seeded', '1')
    }
  }, [STORAGE_KEY, session('e2e-token-0', 36000)] as const)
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
    r.fulfill(json({ campaign_id: LINKED, scene_id: 'scene-1', name: 'Cave', width: 800, height: 600, grid: { cellPx: 50, offsetX: 0, offsetY: 0, show: true, color: '#000000' }, map_image_id: null, map_path: null, fog: null, templates: null })),
  )
  await page.route('**/rest/v1/shared_scene_tokens*', (r) => r.fulfill(json([])))
  await page.route('**/rest/v1/shared_combat?*', (r) =>
    r.fulfill(json({ campaign_id: LINKED, phase: state.phase, round: 1, active_ids: state.phase === 'active' ? ['e0'] : [], updated_at: '2026-01-01T00:00:00Z' })),
  )
  await page.route('**/rest/v1/shared_combatants*', (r) => r.fulfill(json(state.rows)))
  // supabase-js refreshes the token here; each refresh hands out a new access token.
  await page.route('**/auth/v1/token?grant_type=refresh_token', (r) => {
    state.refreshes++
    return r.fulfill(json(session(`e2e-token-${state.refreshes}`, 36000)))
  })
  await page.route('**/auth/v1/user', (r) => r.fulfill(json(user)))
}

/** Make the stored token near expiry and bring the tab "back", so supabase-js refreshes it. */
async function refreshToken(page: Page, state: State) {
  const before = state.refreshes
  await page.evaluate((key) => {
    const s = JSON.parse(localStorage.getItem(key)!)
    s.expires_at = Math.floor(Date.now() / 1000) + 10
    localStorage.setItem(key, JSON.stringify(s))
    document.dispatchEvent(new Event('visibilitychange'))
  }, STORAGE_KEY)
  await expect.poll(() => state.refreshes).toBe(before + 1)
}

test('revealing enemies while gathering, then starting combat, never crashes the player view (T-176)', async ({ page }) => {
  const hookErrors: string[] = []
  page.on('console', (m) => {
    if (m.type() === 'error' && /fewer hooks|more hooks|error #300|error #310|Route render failed/i.test(m.text())) hookErrors.push(m.text())
  })
  page.on('pageerror', (e) => { if (/hooks|#300|#310/.test(e.message)) hookErrors.push(e.message) })

  const state: State = { phase: 'gathering', rows: [brann], refreshes: 0 }
  await setUp(page, state)
  await page.goto(`/#/player/${LOCAL}/session`)
  const strip = page.getByTestId('initiative-strip')
  await expect(strip.getByTestId('strip-round')).toHaveText('Roll for initiative')
  await expect(strip.getByTestId('strip-chip')).toHaveCount(1)

  // The DM reveals five enemies while still gathering.
  state.rows = [brann, ...enemies]
  await refreshToken(page, state)
  await expect(page.getByText('Something went wrong loading this page.')).toHaveCount(0)
  await expect(strip.getByTestId('strip-chip')).toHaveCount(6)

  // The DM starts combat.
  state.phase = 'active'
  await refreshToken(page, state)
  await expect(strip.getByTestId('strip-round')).toHaveText('Round 1')
  await expect(page.getByText('Something went wrong loading this page.')).toHaveCount(0)
  await expect(page.getByTestId('initiative-list')).toBeVisible()
  expect(hookErrors).toEqual([])
})
