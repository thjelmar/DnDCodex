import { test, expect } from './fixtures'
import type { Page } from '@playwright/test'
import { canSetConditions, cleanConditions, rowForToken, shouldAdoptConditions, toggleCondition } from '../src/lib/playerConditions'

// Players set conditions on their own character during a live session (T-136, migration 0049).
// The first block is the pure permission rules. The second mocks Supabase (as player-session.spec.ts
// does) and checks the write path. The third runs the demo (no Supabase) at desktop, phone and
// landscape, from the Me tab and from the card on the player's own token.

const LINKED = '8f1c0b7e-0000-4000-8000-00000000a001'
const LOCAL = 'player-camp-init'
const ME = '11111111-1111-4111-8111-111111111111'
const NOTE = 'note-brann'

type Mock = { rows: Record<string, unknown>[]; calls: { name: string; body: Record<string, unknown> }[] }

const row = (o: Record<string, unknown>) => ({
  campaign_id: LINKED, controlled_by: null, source: 'dm', kind: 'enemy', initiative: 10, sort_order: 0,
  hp: null, max_hp: null, health_marker: null, conditions: [], group_count: null, ...o,
})

async function seedPlayer(page: Page) {
  // A signed-in session with a far-future expiry, so supabase-js never refreshes it.
  await page.addInitScript(
    ([id]) => {
      localStorage.setItem(
        'sb-e2e-placeholder-auth-token',
        JSON.stringify({
          access_token: 'e2e-token', refresh_token: 'e2e-refresh', token_type: 'bearer',
          expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 36000,
          user: { id, aud: 'authenticated', role: 'authenticated', email: 'player@example.test', app_metadata: {}, user_metadata: {}, created_at: '2026-01-01T00:00:00Z' },
        }),
      )
    },
    [ME],
  )
  await page.goto('/')
  await page.waitForFunction(async () => (await indexedDB.databases()).some((d) => d.name === 'dnd-codex'))
  await page.evaluate(
    async ([cid, linked, note]) => {
      await new Promise<void>((res, rej) => {
        const r = indexedDB.open('dnd-codex')
        r.onerror = () => rej(r.error)
        r.onsuccess = () => {
          const tx = r.result.transaction(['campaigns', 'playerNotes'], 'readwrite')
          const t = '2026-01-01T00:00:00Z'
          tx.objectStore('campaigns').put({ id: cid, name: 'Player copy', role: 'player', linkedCampaignId: linked, createdAt: t, updatedAt: t })
          tx.objectStore('playerNotes').put({
            id: note, campaignId: cid, section: 'character', title: 'Brann', body: '', tags: [], date: '', status: '',
            characterData: { abilities: { dex: 14 }, maxHp: 38, currentHp: 38 }, createdAt: t, updatedAt: t,
          })
          tx.oncomplete = () => res()
          tx.onerror = () => rej(tx.error)
        }
      })
    },
    [LOCAL, LINKED, NOTE],
  )
}

async function mockCombat(page: Page, mock: Mock, shared = true, activeId = 'aria') {
  await page.route('**/rest/v1/live_sessions*', (route) =>
    route.fulfill({ contentType: 'application/json', body: JSON.stringify({ campaign_id: LINKED, session_id: null, title: 'Test session', session_date: '', started_at: new Date().toISOString(), discord_voice: null }) }),
  )
  await page.route('**/rest/v1/shared_combat?*', (route) =>
    shared
      ? route.fulfill({ contentType: 'application/json', body: JSON.stringify({ campaign_id: LINKED, phase: 'active', round: 2, active_ids: [activeId], updated_at: '2026-01-01T00:00:00Z' }) })
      : route.fulfill({ status: 406, contentType: 'application/json', body: JSON.stringify({ code: 'PGRST116', message: 'no rows', details: '', hint: '' }) }),
  )
  await page.route('**/rest/v1/shared_combatants*', (route) => route.fulfill({ contentType: 'application/json', body: JSON.stringify(mock.rows) }))
  for (const name of ['join_combat', 'set_combat_initiative', 'leave_combat', 'end_my_turn', 'set_my_conditions']) {
    await page.route(`**/rest/v1/rpc/${name}`, (route) => {
      mock.calls.push({ name, body: route.request().postDataJSON() })
      return route.fulfill({ contentType: 'application/json', body: JSON.stringify('new-row-id') })
    })
  }
}

const rowsFor = (withMe = true) => [
  row({ id: 'grok', name: 'Grok the Ogre', initiative: 19, sort_order: 0, health_marker: 'bloodied' }),
  row({ id: 'aria', name: 'Aria', kind: 'pc', initiative: 17, sort_order: 1, hp: 24, max_hp: 31, source: 'player', controlled_by: '22222222-2222-4222-8222-222222222222' }),
  ...(withMe ? [row({ id: 'brann', name: 'Brann', kind: 'pc', initiative: 14, sort_order: 2, hp: 38, max_hp: 38, source: 'player', controlled_by: ME })] : []),
  row({ id: 'thugs', name: 'Thugs', initiative: 12, sort_order: 3, group_count: 3 }),
]


test.describe('condition permission rules', () => {
  test('a player may change only a row they control', () => {
    expect(canSetConditions({ controlledBy: 'p1' }, 'p1')).toBe(true)
    expect(canSetConditions({ controlledBy: 'p2' }, 'p1')).toBe(false)
    expect(canSetConditions({ controlledBy: null }, 'p1')).toBe(false) // a DM monster
    expect(canSetConditions({ controlledBy: 'p1' }, null)).toBe(false)
  })

  test('only known conditions survive, once each, in the standard order', () => {
    expect(cleanConditions(['Prone', 'Hacked', 'Blinded', 'Prone'])).toEqual(['Blinded', 'Prone'])
    expect(toggleCondition(['Prone'], 'Poisoned')).toEqual(['Poisoned', 'Prone'])
    expect(toggleCondition(['Prone', 'Poisoned'], 'Prone')).toEqual(['Poisoned'])
  })

  test('the DM adopts a player edit unless the DM changed the conditions first', () => {
    const shared = { controlledBy: 'p1', conditions: ['Prone'] }
    // Nothing the DM did since the last upload: adopt.
    expect(shouldAdoptConditions(shared, { conditions: [] }, { conditions: [] })).toBe(true)
    // The DM added Stunned meanwhile: the DM wins.
    expect(shouldAdoptConditions(shared, { conditions: [] }, { conditions: ['Stunned'] })).toBe(false)
    // The row already matches what was uploaded: nothing to adopt (the echo of the DM's own push).
    expect(shouldAdoptConditions({ controlledBy: 'p1', conditions: ['Prone'] }, { conditions: ['Prone'] }, { conditions: ['Prone'] })).toBe(false)
    // A monster row is never adopted from the player channel.
    expect(shouldAdoptConditions({ controlledBy: null, conditions: ['Prone'] }, { conditions: [] }, { conditions: [] })).toBe(false)
  })

  test('a token maps to the row the player controls with its name, or their only row', () => {
    const rows = [
      { id: 'a', name: 'Brann', controlledBy: 'p1' },
      { id: 'b', name: 'Aria', controlledBy: 'p2' },
    ]
    expect(rowForToken(rows, ' brann ', 'p1')?.id).toBe('a')
    expect(rowForToken(rows, 'Aria', 'p1')?.id).toBe('a') // p1's only row
    expect(rowForToken([...rows, { id: 'c', name: 'Cleo', controlledBy: 'p1' }], 'Aria', 'p1')).toBeNull()
    expect(rowForToken(rows, 'Brann', null)).toBeNull()
  })
})

test.describe('write path (Supabase mocked)', () => {
  test.use({ viewport: { width: 1280, height: 900 } })

  test('Me offers the controls for the player\'s own row and calls set_my_conditions for it', async ({ page }) => {
    const mock: Mock = { rows: rowsFor(), calls: [] }
    await seedPlayer(page)
    await mockCombat(page, mock)
    await page.goto(`/#/player/${LOCAL}/session`)
    await page.getByRole('tab', { name: 'Me' }).click()
    const mine = page.getByTestId('my-conditions')
    await expect(mine).toHaveCount(1) // Brann only, never Aria's or a monster's
    await expect(mine).toHaveAttribute('aria-label', 'Conditions for Brann')
    await mine.getByRole('button', { name: 'Prone' }).click()
    await expect(mine.getByRole('button', { name: 'Prone' })).toHaveAttribute('aria-pressed', 'true')
    const calls = mock.calls.filter((c) => c.name === 'set_my_conditions')
    expect(calls).toHaveLength(1)
    expect(calls[0].body).toEqual({ cid: LINKED, rid: 'brann', conds: ['Prone'] })
  })

  test('a refused write shows the server message and leaves the chip off', async ({ page }) => {
    const mock: Mock = { rows: rowsFor(), calls: [] }
    await seedPlayer(page)
    await mockCombat(page, mock)
    await page.route('**/rest/v1/rpc/set_my_conditions', (route) =>
      route.fulfill({ status: 400, contentType: 'application/json', body: JSON.stringify({ message: 'You can only change conditions on your own character.' }) }),
    )
    await page.goto(`/#/player/${LOCAL}/session`)
    await page.getByRole('tab', { name: 'Me' }).click()
    const mine = page.getByTestId('my-conditions')
    await mine.getByRole('button', { name: 'Poisoned' }).click()
    await expect(mine.getByRole('alert')).toContainText('only change conditions on your own character')
    await expect(mine.getByRole('button', { name: 'Poisoned' })).toHaveAttribute('aria-pressed', 'false')
  })
})

const DEMO = '/#/player/demo-player-campaign-0001/session'

async function joinDemo(page: Page) {
  await page.addInitScript(() => sessionStorage.setItem('codex-demo', '1'))
  await page.goto(DEMO)
  await expect(page.locator('.tabletop-view')).toBeVisible()
  const toggle = page.getByTestId('demo-controls-toggle').first()
  await toggle.click()
  await page.getByTestId('demo-ask').first().click()
  await toggle.click()
  await page.getByTestId('initiative-strip').getByTestId('join-initiative').first().click()
  await page.getByTestId('join-submit').click()
  await expect(page.getByTestId('strip-chip').first()).toBeVisible()
}

test.describe('demo (no Supabase)', () => {
  test('desktop: the Me tab sets a condition and the token shows it', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await joinDemo(page)
    await page.getByRole('tab', { name: 'Me' }).click()
    await expect(page.getByTestId('my-conditions')).toHaveCount(1)
    await page.getByTestId('my-conditions').getByRole('button', { name: 'Prone' }).click()
    await expect(page.getByTestId('me-tab').locator('.pl-cond')).toHaveText('Prone')
    await expect(page.locator('.tabletop-view .tabletop-cond-cover, .tabletop-view .tabletop-cond-pip').first()).toBeAttached()
    await page.getByTestId('my-conditions').getByRole('button', { name: 'Prone' }).click()
    await expect(page.getByTestId('me-tab').locator('.pl-cond')).toHaveCount(0)
  })

  for (const size of [{ n: 'phone portrait', w: 390, h: 844 }, { n: 'phone landscape', w: 844, h: 390 }]) {
    test.describe(size.n, () => {
      test.use({ isMobile: true, hasTouch: true })
      test('tapping the own token opens its card with the condition chips', async ({ page }) => {
        await page.setViewportSize({ width: size.w, height: size.h })
        await joinDemo(page)
        // Select the player's own token by its label on the board.
        const b = (await page.locator('.tabletop-view g.tabletop-token.own').first().boundingBox())!
        await page.touchscreen.tap(b.x + b.width / 2, b.y + b.height / 2)
        const toggle = page.getByTestId('token-conditions-toggle')
        await expect(toggle).toBeVisible()
        await toggle.tap()
        const chips = page.getByTestId('my-conditions').last()
        await chips.getByRole('button', { name: 'Poisoned' }).tap()
        await expect(chips.getByRole('button', { name: 'Poisoned' })).toHaveAttribute('aria-pressed', 'true')
        await expect(page.locator('.token-status-conds')).toContainText('Poisoned')
      })
    })
  }
})
