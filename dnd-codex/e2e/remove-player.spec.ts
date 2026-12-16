import { test, expect } from '@playwright/test'
import type { Page, Route } from '@playwright/test'

// The campaign owner removes a player and replaces the invite code (T-212), and the removed
// player's app lets the campaign go without losing their notes. Supabase is mocked: every
// request to the placeholder host is aborted unless a test routes it.

const CAMP = '8f1c0b7e-0000-4000-8000-00000000c212'
const LOCAL = '8f1c0b7e-0000-4000-8000-00000000d212'
const DM = '33333333-3333-4333-8333-333333333333'
const PLAYER = '44444444-4444-4444-8444-444444444444'
const AUTH_KEY = 'sb-e2e-placeholder-auth-token'
const T = '2026-01-01T00:00:00Z'

test.use({ viewport: { width: 390, height: 844 } })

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

async function blockSupabase(page: Page) {
  await page.route(/\.supabase\.co\//, (route) => route.abort())
}

async function seed(page: Page, store: 'campaigns' | 'playerNotes', row: Record<string, unknown>) {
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

const campaignRow = (over: Record<string, unknown>) => ({
  id: CAMP, name: 'Sunken Keep', summary: '', description: '', color: '#a33', relatedCampaignIds: [],
  archived: false, coverImageId: null, role: 'dm', externalLinks: [], linkedCampaignId: null,
  createdAt: T, updatedAt: T, ...over,
})

const json = (route: Route, body: unknown) => route.fulfill({ contentType: 'application/json', body: JSON.stringify(body) })

/** A cloud campaign with one player. Records the writes the page makes. */
async function mockCloud(page: Page, ownerId: string) {
  const cloud = { code: 'OLDCDE', removed: [] as string[], codes: [] as string[], deleteFails: false }
  await page.route('**/rest/v1/campaigns?*', (route) => {
    const req = route.request()
    if (req.method() === 'PATCH') {
      cloud.code = req.postDataJSON().join_code
      cloud.codes.push(cloud.code)
      return json(route, [{ join_code: cloud.code }])
    }
    if (req.method() === 'GET' && req.url().includes('join_code')) return json(route, { join_code: cloud.code, owner_id: ownerId })
    return route.abort()
  })
  await page.route('**/rest/v1/campaign_members?*', (route) => {
    const req = route.request()
    if (req.method() === 'DELETE') {
      if (cloud.deleteFails) return json(route, [])
      cloud.removed.push(new URL(req.url()).searchParams.get('user_id')!.replace('eq.', ''))
      return json(route, [{ user_id: PLAYER }])
    }
    if (req.method() === 'GET')
      return json(route, [
        { user_id: DM, role: 'dm', color: null, joined_at: T, profiles: { display_name: 'Dana', avatar_url: null } },
        ...(cloud.removed.length ? [] : [{ user_id: PLAYER, role: 'player', color: null, joined_at: T, profiles: { display_name: 'Robin', avatar_url: null } }]),
      ])
    return route.abort()
  })
  return cloud
}

async function openInvite(page: Page, userId: string, ownerId: string) {
  await blockSupabase(page)
  const cloud = await mockCloud(page, ownerId)
  await signIn(page, userId)
  await page.goto('/')
  await seed(page, 'campaigns', campaignRow({}))
  await page.goto(`/#/campaign/${CAMP}`)
  await page.getByRole('button', { name: 'Invite players' }).click()
  await expect(page.getByText('Robin')).toBeVisible()
  return cloud
}

test.describe('the owner manages players', () => {
  test('removes a player after naming them, then offers a new invite code', async ({ page }) => {
    const cloud = await openInvite(page, DM, DM)

    await page.getByRole('button', { name: 'Remove Robin' }).click()
    const dialog = page.getByRole('dialog')
    await expect(dialog).toContainText('Robin')
    await expect(dialog).toContainText('lose access')
    await dialog.getByRole('button', { name: 'Cancel' }).click()
    expect(cloud.removed).toEqual([])
    await expect(page.getByText('Robin')).toBeVisible()

    await page.getByRole('button', { name: 'Remove Robin' }).click()
    await dialog.getByRole('button', { name: 'Remove player' }).click()
    await expect(dialog).toContainText('could use it to rejoin')
    expect(cloud.removed).toEqual([PLAYER])

    await dialog.getByRole('button', { name: 'New invite code' }).click()
    await expect(page.getByText('No players have joined yet.')).toBeVisible()
    expect(cloud.codes).toHaveLength(1)
    await expect(page.locator('code')).toHaveText(cloud.codes[0])
    expect(cloud.codes[0]).toMatch(/^[A-HJKMNP-Z2-9]{6}$/)
  })

  test('replaces the invite code only after a confirmation', async ({ page }) => {
    const cloud = await openInvite(page, DM, DM)
    const button = page.getByRole('button', { name: 'New invite code' })
    const dialog = page.getByRole('dialog')

    await button.click()
    await expect(dialog).toContainText('stop working')
    await expect(dialog).toContainText('Current players stay')
    await page.keyboard.press('Escape')
    await expect(dialog).toHaveCount(0)
    expect(cloud.codes).toEqual([])

    await button.click()
    await dialog.getByRole('button', { name: 'New invite code' }).click()
    await expect(page.locator('code')).not.toHaveText('OLDCDE')
    expect(cloud.codes).toHaveLength(1)
  })

  test('says so when the player could not be removed', async ({ page }) => {
    const cloud = await openInvite(page, DM, DM)
    cloud.deleteFails = true
    await page.getByRole('button', { name: 'Remove Robin' }).click()
    await page.getByRole('dialog').getByRole('button', { name: 'Remove player' }).click()
    await expect(page.getByText('Couldn’t remove Robin.')).toBeVisible()
    await expect(page.getByRole('dialog')).toHaveCount(0)
  })

  test('shows neither button to someone who does not own the campaign', async ({ page }) => {
    await openInvite(page, PLAYER, DM)
    await expect(page.getByRole('button', { name: /^Remove / })).toHaveCount(0)
    await expect(page.getByRole('button', { name: 'New invite code' })).toHaveCount(0)
  })
})

test.describe('a removed player', () => {
  async function openPlayer(page: Page, memberships: { campaign_id: string }[] | 'fail') {
    await blockSupabase(page)
    const cloud = { memberships }
    // The sync that runs first gets an empty, working backend; blocked, it would retry for seconds.
    await page.route('**/rest/v1/**', (route) =>
      route.request().method() === 'GET' ? json(route, []) : route.fulfill({ status: 201, contentType: 'application/json', body: '[]' }),
    )
    await page.route('**/rest/v1/campaign_members?*', (route) =>
      cloud.memberships === 'fail' ? route.abort() : json(route, cloud.memberships),
    )
    await signIn(page, PLAYER)
    await page.goto('/')
    await seed(page, 'campaigns', campaignRow({ id: LOCAL, role: 'player', linkedCampaignId: CAMP }))
    await seed(page, 'playerNotes', {
      id: 'n1', campaignId: LOCAL, section: 'notes', title: 'The lich’s name', body: '', tags: [], date: '', status: '', createdAt: T, updatedAt: T,
    })
    await page.reload()
    return cloud
  }

  // The card itself, not the pin button beside it (T-230).
  const card = (page: Page) => page.locator('.home-ccard', { hasText: 'Sunken Keep' })

  test('finds the campaign moved out of their list, with their notes kept', async ({ page }) => {
    await openPlayer(page, [])
    await expect(card(page)).toContainText('No longer in this campaign')
    await card(page).click()
    await expect(page.getByTestId('removed-banner')).toBeVisible()
    await expect(page.getByText('The lich’s name')).toBeVisible()
    await expect(page.getByText('Loading…')).toHaveCount(0)
  })

  test('keeps the campaign while they are a member, or when the check fails', async ({ page }) => {
    const cloud = await openPlayer(page, [{ campaign_id: CAMP }])
    await expect(card(page)).toContainText('No session set')
    cloud.memberships = 'fail'
    await page.reload()
    await page.waitForTimeout(1500)
    await expect(card(page)).toContainText('No session set')
  })

  test('gets the campaign back after rejoining', async ({ page }) => {
    const cloud = await openPlayer(page, [])
    await expect(card(page)).toContainText('No longer in this campaign')
    cloud.memberships = [{ campaign_id: CAMP }]
    await page.reload()
    await expect(card(page)).toContainText('No session set')
  })
})
