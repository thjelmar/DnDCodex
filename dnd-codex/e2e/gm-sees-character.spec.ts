import { test, expect } from '@playwright/test'
import type { Page, Route } from '@playwright/test'

// T-270: the Game Master sees each player's active character, read-only; the player's app
// sends only the shareable fields. Supabase is mocked: every request to the placeholder
// host is aborted unless a test routes it.

const CAMP = '8f1c0b7e-0000-4000-8000-00000000c270'
const LOCAL = '8f1c0b7e-0000-4000-8000-00000000d270'
const DM = '33333333-3333-4333-8333-333333333333'
const PLAYER = '44444444-4444-4444-8444-444444444444'
const PLAYER2 = '55555555-5555-4555-8555-555555555555'
const AUTH_KEY = 'sb-e2e-placeholder-auth-token'
const T = '2026-01-01T00:00:00Z'

async function signIn(page: Page, id: string) {
  await page.addInitScript(
    ([key, uid]) => {
      localStorage.setItem(
        key,
        JSON.stringify({
          access_token: 'e2e-token', refresh_token: 'e2e-refresh', token_type: 'bearer',
          expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 36000,
          user: { id: uid, aud: 'authenticated', role: 'authenticated', email: 'x@example.test', app_metadata: {}, user_metadata: {}, created_at: '2026-01-01T00:00:00Z' },
        }),
      )
    },
    [AUTH_KEY, id],
  )
}

async function seed(page: Page, store: string, row: Record<string, unknown>) {
  await page.waitForFunction(async () => (await indexedDB.databases()).some((d) => d.name === 'dnd-codex'))
  await page.evaluate(
    async ([name, value]) => {
      await new Promise<void>((res, rej) => {
        const r = indexedDB.open('dnd-codex')
        r.onerror = () => rej(r.error)
        r.onsuccess = () => {
          const tx = r.result.transaction([name as string], 'readwrite')
          tx.objectStore(name as string).put(value)
          tx.oncomplete = () => res()
          tx.onerror = () => rej(tx.error)
        }
      })
    },
    [store, row] as const,
  )
}

const json = (route: Route, body: unknown) => route.fulfill({ contentType: 'application/json', body: JSON.stringify(body) })

const campaignRow = (over: Record<string, unknown>) => ({
  id: CAMP, name: 'Sunken Keep', summary: '', description: '', color: '#a33', relatedCampaignIds: [],
  archived: false, coverImageId: null, role: 'dm', externalLinks: [], linkedCampaignId: null,
  createdAt: T, updatedAt: T, ...over,
})

const sheet = {
  species: 'Half-elf', classes: [{ name: 'Rogue', level: 3 }], background: 'Criminal', alignment: 'CN', level: 3,
  abilities: { str: 8, dex: 16, con: 12, int: 10, wis: 12, cha: 14 },
  saveProficiencies: ['dex'], skillProficiencies: ['Stealth'], ac: 14, maxHp: 22, currentHp: 20,
  speeds: { walk: 30 }, currency: { pp: 0, gp: 120, ep: 0, sp: 0, cp: 0 },
  inventory: [{ name: 'Thieves’ tools', qty: 1, equipped: false }],
  personality: { traits: 'SECRET-PERSONALITY' },
}

test.describe('the Game Master sees the shared character', () => {
  test.use({ viewport: { width: 390, height: 844 } })

  async function openJoined(page: Page, shared: unknown) {
    await page.route(/\.supabase\.co\//, (route) => route.abort())
    await page.route('**/rest/v1/campaigns?*', (route) => json(route, { join_code: 'ABC234', owner_id: DM }))
    await page.route('**/rest/v1/campaign_members?*', (route) =>
      json(route, [
        { user_id: DM, role: 'dm', color: null, joined_at: T, profiles: { display_name: 'Dana', avatar_url: null } },
        { user_id: PLAYER, role: 'player', color: null, joined_at: T, profiles: { display_name: 'Robin', avatar_url: null } },
        { user_id: PLAYER2, role: 'player', color: null, joined_at: T, profiles: { display_name: 'Sam', avatar_url: null } },
      ]),
    )
    await page.route('**/rest/v1/shared_characters?*', (route) =>
      shared === 'fail' ? route.fulfill({ status: 404, contentType: 'application/json', body: JSON.stringify({ code: 'PGRST205', message: 'Could not find the table' }) }) : json(route, shared),
    )
    await signIn(page, DM)
    await page.goto('/')
    await seed(page, 'campaigns', campaignRow({}))
    await page.goto(`/#/campaign/${CAMP}/players`)
    await expect(page.getByText('Robin')).toBeVisible()
  }

  test('cards show name, class and level; the pop-up is read-only', async ({ page }) => {
    await openJoined(page, [{ user_id: PLAYER, snapshot: { name: 'Vara', sheet } }])
    const robin = page.getByTestId('member-card').filter({ hasText: 'Robin' })
    await expect(robin.getByTestId('member-character')).toContainText('Vara · Rogue 3')
    await expect(page.getByTestId('member-card').filter({ hasText: 'Sam' }).getByTestId('member-no-character')).toHaveText('No character shared yet')

    await robin.getByTestId('member-character').click()
    const dialog = page.getByRole('dialog')
    await expect(dialog).toContainText('Half-elf')
    await expect(dialog).toContainText('Thieves’ tools')
    await expect(dialog).toContainText('120 gp')
    // Nothing rolls and nothing edits.
    await expect(dialog.locator('.tap-roll, .tap-roll-bar, input, textarea')).toHaveCount(0)
    await expect(dialog.getByRole('button')).toHaveCount(1)

    await dialog.getByTestId('shared-char-close').click()
    await expect(dialog).toHaveCount(0)

    // Tapping outside closes it too, sideways on a phone.
    await page.setViewportSize({ width: 844, height: 390 })
    await robin.getByTestId('member-character').click()
    await expect(dialog).toBeVisible()
    await expect(dialog.getByTestId('shared-char-close')).toBeInViewport()
    await page.mouse.click(5, 5)
    await expect(dialog).toHaveCount(0)
  })

  test('a damaged sheet is skipped and the page still works', async ({ page }) => {
    await openJoined(page, [
      { user_id: PLAYER, snapshot: { name: 'Vara', sheet } },
      { user_id: PLAYER2, snapshot: { name: 'Broken', sheet: { ...sheet, inventory: [null] } } },
    ])
    await expect(page.getByTestId('member-character')).toHaveCount(1)
    await expect(page.getByTestId('member-card').filter({ hasText: 'Sam' }).getByTestId('member-no-character')).toBeVisible()
    await expect(page.getByRole('button', { name: 'Remove Sam' })).toBeVisible()
  })

  test('shows cards without a character when the table is missing', async ({ page }) => {
    await openJoined(page, 'fail')
    await expect(page.getByTestId('member-no-character')).toHaveCount(2)
    await expect(page.getByText('Robin')).toBeVisible()
  })
})

test.describe('the player sends only the shareable fields', () => {
  test('writes the active character once, without notes or backstory', async ({ page }) => {
    const writes: Record<string, unknown>[] = []
    await page.route(/\.supabase\.co\//, (route) => route.abort())
    await page.route('**/rest/v1/**', (route) => {
      const req = route.request()
      if (req.url().includes('/shared_characters') && req.method() === 'POST') {
        writes.push(req.postDataJSON())
        return route.fulfill({ status: 201, contentType: 'application/json', body: '[]' })
      }
      if (req.url().includes('/campaign_members')) return json(route, [{ campaign_id: CAMP }])
      return req.method() === 'GET' ? json(route, []) : route.fulfill({ status: 201, contentType: 'application/json', body: '[]' })
    })
    await signIn(page, PLAYER)
    await page.goto('/')
    await seed(page, 'campaigns', campaignRow({ id: LOCAL, role: 'player', linkedCampaignId: CAMP }))
    await seed(page, 'playerNotes', {
      id: 'c1', campaignId: LOCAL, section: 'character', title: 'Vara', body: '<p>SECRET-BACKSTORY</p>', tags: [], date: '', status: '',
      active: true, characterData: sheet, createdAt: T, updatedAt: T,
    })
    await seed(page, 'playerNotes', {
      id: 'n1', campaignId: LOCAL, section: 'notes', title: 'SECRET-NOTE', body: 'SECRET-NOTE-BODY', tags: [], date: '', status: '', createdAt: T, updatedAt: T,
    })
    await page.reload()
    await expect.poll(() => writes.length, { timeout: 15000 }).toBeGreaterThan(0)
    const body = JSON.stringify(writes[0])
    expect(writes[0]).toMatchObject({ campaign_id: CAMP, user_id: PLAYER, character_id: 'c1' })
    expect(body).toContain('Thieves’ tools')
    for (const secret of ['SECRET-BACKSTORY', 'SECRET-NOTE', 'SECRET-PERSONALITY']) expect(body).not.toContain(secret)

    await page.goto(`/#/player/${LOCAL}/characters`)
    await expect(page.getByTestId('gm-sees-note')).toContainText('Your Game Master can see this character’s sheet')
  })

  test('sends nothing in a solo campaign', async ({ page }) => {
    let sent = 0
    await page.route(/\.supabase\.co\//, (route) => route.abort())
    await page.route('**/rest/v1/shared_characters*', (route) => {
      sent++
      return route.fulfill({ status: 201, contentType: 'application/json', body: '[]' })
    })
    await signIn(page, PLAYER)
    await page.goto('/')
    await seed(page, 'campaigns', campaignRow({ id: LOCAL, role: 'player', linkedCampaignId: null }))
    await seed(page, 'playerNotes', {
      id: 'c1', campaignId: LOCAL, section: 'character', title: 'Vara', body: '', tags: [], date: '', status: '', active: true, characterData: sheet, createdAt: T, updatedAt: T,
    })
    await page.reload()
    await page.waitForTimeout(4000)
    expect(sent).toBe(0)
  })
})
