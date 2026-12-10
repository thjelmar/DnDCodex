import { test, expect } from '@playwright/test'
import type { Page, Route } from '@playwright/test'
import { emptyCombat, makeCombatant } from '../src/lib/combat'

// A DM's live session must survive a page reload (T-177), and losing the sign-in
// must never look like a deleted campaign (T-178). Supabase is mocked: every
// request to the placeholder host is aborted unless a test routes it.

const CAMP = '8f1c0b7e-0000-4000-8000-00000000c177'
const DM = '33333333-3333-4333-8333-333333333333'
const AUTH_KEY = 'sb-e2e-placeholder-auth-token'

async function signIn(page: Page) {
  // A session with a far-future expiry, so supabase-js never tries to refresh it.
  await page.addInitScript(
    ([key, id]) => {
      if (sessionStorage.getItem('e2e.signedOut')) return
      localStorage.setItem(
        key,
        JSON.stringify({
          access_token: 'e2e-token', refresh_token: 'e2e-refresh', token_type: 'bearer',
          expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 36000,
          user: { id, aud: 'authenticated', role: 'authenticated', email: 'dm@example.test', app_metadata: {}, user_metadata: {}, created_at: '2026-01-01T00:00:00Z' },
        }),
      )
    },
    [AUTH_KEY, DM],
  )
}

/** Adds a DM campaign that sync has marked as backed up in the cloud. */
async function seedCampaign(page: Page) {
  await page.goto('/')
  await page.waitForFunction(async () => (await indexedDB.databases()).some((d) => d.name === 'dnd-codex'))
  await page.evaluate(async (cid) => {
    await new Promise<void>((res, rej) => {
      const r = indexedDB.open('dnd-codex')
      r.onerror = () => rej(r.error)
      r.onsuccess = () => {
        const tx = r.result.transaction(['campaigns', 'syncState'], 'readwrite')
        const t = '2026-01-01T00:00:00Z'
        tx.objectStore('campaigns').put({ id: cid, name: 'Reload Keep', role: 'dm', color: '#a33', createdAt: t, updatedAt: t })
        tx.objectStore('syncState').put({ campaignId: cid, cursor: t })
        tx.oncomplete = () => res()
        tx.onerror = () => rej(tx.error)
      }
    })
  }, CAMP)
}

/** Aborts every Supabase request; later routes registered by a test win. */
async function blockSupabase(page: Page) {
  await page.route(/\.supabase\.co\//, (route) => route.abort())
}

const liveRow = () => ({ campaign_id: CAMP, session_id: null, title: 'Session', session_date: '', started_at: new Date().toISOString(), discord_voice: null })
const delay = (ms: number) => new Promise((r) => setTimeout(r, ms))

test.describe('a live session survives a reload (T-177)', () => {
  test.use({ viewport: { width: 1280, height: 900 } })

  test('the players’ combat is not taken down while the live session is still loading', async ({ page }) => {
    await blockSupabase(page)
    await signIn(page)
    await seedCampaign(page)
    // A combat running on the DM's screen, already mirrored to players.
    const combat = { ...emptyCombat(), active: true, campaignId: CAMP, combatants: [makeCombatant({ name: 'Aria', isPC: true, initiative: 15 })] }
    await page.evaluate((c) => localStorage.setItem('codex.combat', JSON.stringify(c)), combat)

    const deletes: string[] = []
    // The live-session read is slow (a reload on a busy connection); the combat read is fast.
    await page.route('**/rest/v1/live_sessions*', async (route: Route) => {
      await delay(2500)
      await route.fulfill({ contentType: 'application/json', body: JSON.stringify(liveRow()) }).catch(() => {})
    })
    await page.route('**/rest/v1/shared_combat?*', (route) => {
      if (route.request().method() === 'DELETE') {
        deletes.push(route.request().url())
        return route.fulfill({ status: 204, body: '' })
      }
      if (route.request().method() === 'GET')
        return route.fulfill({ contentType: 'application/json', body: JSON.stringify({ campaign_id: CAMP, phase: 'active', round: 1, active_ids: [], updated_at: '2026-01-01T00:00:00Z' }) })
      return route.fulfill({ status: 201, contentType: 'application/json', body: '[]' })
    })
    await page.route('**/rest/v1/shared_combatants*', (route) => route.fulfill({ contentType: 'application/json', body: '[]' }))

    await page.goto(`/#/campaign/${CAMP}`)
    await expect(page.locator('.camp-crumb').getByRole('link', { name: 'Reload Keep' })).toBeVisible()
    await page.waitForTimeout(2000) // before the live-session read returns
    expect(deletes, 'the combat was deleted before the live session loaded').toEqual([])
  })

  test('Run mode never offers “Start live session” before it knows, and resumes the running one', async ({ page }) => {
    await blockSupabase(page)
    await signIn(page)
    await seedCampaign(page)
    let release!: () => void
    const gate = new Promise<void>((r) => (release = r))
    await page.route('**/rest/v1/live_sessions*', async (route: Route) => {
      await gate
      await route.fulfill({ contentType: 'application/json', body: JSON.stringify(liveRow()) }).catch(() => {})
    })
    await page.goto(`/#/run/${CAMP}`)
    await expect(page.getByText('Checking live session…')).toBeVisible()
    await expect(page.getByRole('button', { name: /Start live session/ })).toHaveCount(0)
    release()
    await expect(page.locator('.run-live-on')).toHaveText(/Live/)
  })

  test('a failed read shows a message and a Retry button, not “Start live session”', async ({ page }) => {
    await blockSupabase(page)
    await signIn(page)
    await seedCampaign(page)
    let fail = true
    await page.route('**/rest/v1/live_sessions*', (route) =>
      fail
        ? route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ message: 'boom' }) })
        : route.fulfill({ contentType: 'application/json', body: JSON.stringify(liveRow()) }),
    )
    await page.goto(`/#/run/${CAMP}`)
    await expect(page.getByText('Couldn’t check the live session.')).toBeVisible()
    await expect(page.getByRole('button', { name: /Start live session/ })).toHaveCount(0)
    fail = false
    await page.getByRole('button', { name: 'Retry' }).click()
    await expect(page.locator('.run-live-on')).toHaveText(/Live/)
  })
})

test.describe('losing the sign-in never looks like a deleted campaign (T-178)', () => {
  test.use({ viewport: { width: 1280, height: 900 } })
  const campaignLink = (page: Page) => page.locator('.camp-crumb').getByRole('link', { name: 'Reload Keep' })
  const signInButton = (page: Page) => page.getByRole('button', { name: 'Sign in', exact: true }).filter({ visible: true })

  test('an idle tab whose refresh is refused keeps the campaign and shows signed out', async ({ page }) => {
    await blockSupabase(page)
    await signIn(page)
    await seedCampaign(page)
    await page.route('**/auth/v1/token*', (route) =>
      route.fulfill({ status: 400, contentType: 'application/json', body: JSON.stringify({ code: 400, error_code: 'refresh_token_not_found', msg: 'Invalid Refresh Token: Refresh Token Not Found' }) }),
    )
    await page.goto(`/#/campaign/${CAMP}`)
    await expect(campaignLink(page)).toBeVisible()

    // The tab sat in the background until the access token ran out; on return,
    // supabase-js tries to refresh, the server refuses, and the session is dropped.
    await page.evaluate((key) => {
      sessionStorage.setItem('e2e.signedOut', '1') // stop the init script signing back in
      const s = JSON.parse(localStorage.getItem(key)!)
      s.expires_at = Math.floor(Date.now() / 1000) - 60
      localStorage.setItem(key, JSON.stringify(s))
      const setVis = (v: string) => {
        Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => v })
        document.dispatchEvent(new Event('visibilitychange'))
      }
      setVis('hidden')
      setVis('visible')
    }, AUTH_KEY)
    await expect(signInButton(page).first()).toBeVisible()
    await page.waitForTimeout(1000) // let the sign-out handling run
    await expect(campaignLink(page)).toBeVisible()
    await expect(page.getByText('That campaign doesn\'t exist.')).toHaveCount(0)
    await page.reload()
    await expect(campaignLink(page)).toBeVisible()
  })

  test('signed out with the campaign not on this device: a sign-in prompt, not “doesn’t exist”', async ({ page }) => {
    await blockSupabase(page)
    await page.addInitScript((id) => localStorage.setItem('codex.lastUserId', id), DM)
    await page.goto(`/#/campaign/${CAMP}`)
    await expect(page.getByRole('heading', { name: 'You’re signed out' })).toBeVisible()
    await expect(page.getByText('That campaign doesn\'t exist.')).toHaveCount(0)
    await page.locator('.empty').getByRole('button', { name: 'Sign in' }).click()
    await expect(page.getByRole('button', { name: 'Continue with Google' })).toBeVisible()
    // Run mode says the same.
    await page.goto(`/#/run/${CAMP}`)
    await expect(page.getByRole('heading', { name: 'You’re signed out' })).toBeVisible()
  })

  test('signed in, a campaign that really is missing still says it doesn’t exist', async ({ page }) => {
    await blockSupabase(page)
    await signIn(page)
    await page.goto(`/#/campaign/${CAMP}`)
    await expect(page.getByText('That campaign doesn\'t exist.')).toBeVisible()
    await expect(page.getByRole('heading', { name: 'You’re signed out' })).toHaveCount(0)
  })

  test('choosing Sign out still removes the cloud-backed copy from this device', async ({ page }) => {
    await blockSupabase(page)
    await signIn(page)
    await seedCampaign(page)
    await page.route('**/auth/v1/logout*', (route) => route.fulfill({ status: 204, body: '' }))
    await page.goto(`/#/campaign/${CAMP}`)
    await expect(campaignLink(page)).toBeVisible()
    await page.evaluate(() => sessionStorage.setItem('e2e.signedOut', '1'))
    await page.getByRole('button', { name: 'Sign out' }).click()
    await expect(page.getByRole('heading', { name: 'You’re signed out' })).toBeVisible()
    const left = await page.evaluate(
      (cid) =>
        new Promise<number>((res) => {
          const r = indexedDB.open('dnd-codex')
          r.onsuccess = () => {
            const q = r.result.transaction('campaigns').objectStore('campaigns').count(cid)
            q.onsuccess = () => res(q.result)
          }
        }),
      CAMP,
    )
    expect(left).toBe(0)
  })
})
