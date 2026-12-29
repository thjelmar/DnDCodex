import { test, expect } from '@playwright/test'
import type { Page } from '@playwright/test'

// The DM's Discord voice settings (T-304): not linked, waiting with a code,
// linked, and a campaign with only an old pasted link. Supabase is mocked: every
// request to the placeholder host is aborted unless a route here answers it.

const CAMP = '8f1c0b7e-0000-4000-8000-00000000d304'
const DM = '33333333-3333-4333-8333-333333333333'
const GUILD = '111111111111111111'
const CHANNEL = '222222222222222222'
const SHOTS = process.env.E2E_SHOTS

interface Mock {
  link: Record<string, string> | null
  rpc: number
  deletes: string[]
}

async function open(page: Page, campaign: Record<string, unknown> = {}): Promise<Mock> {
  const mock: Mock = { link: null, rpc: 0, deletes: [] }
  await page.route(/\.supabase\.co\//, (route) => route.abort())
  await page.route('**/rest/v1/discord_links*', (route) => {
    if (route.request().method() === 'DELETE') {
      mock.deletes.push(route.request().url())
      mock.link = null
      return route.fulfill({ status: 204, body: '' })
    }
    return route.fulfill({ contentType: 'application/json', body: JSON.stringify(mock.link ? [mock.link] : []) })
  })
  await page.route('**/rest/v1/live_sessions*', (route) =>
    route.request().method() === 'PATCH'
      ? route.fulfill({ status: 204, body: '' })
      : route.fulfill({ contentType: 'application/json', body: '[]' }),
  )
  await page.route('**/rest/v1/rpc/create_discord_link_code', (route) => {
    mock.rpc += 1
    return route.fulfill({ contentType: 'application/json', body: JSON.stringify('K7MQ2F9T') })
  })
  await page.addInitScript((id) => {
    localStorage.setItem(
      'sb-e2e-placeholder-auth-token',
      JSON.stringify({
        access_token: 'e2e-token', refresh_token: 'e2e-refresh', token_type: 'bearer',
        expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 36000,
        user: { id, aud: 'authenticated', role: 'authenticated', email: 'dm@example.test', app_metadata: {}, user_metadata: {}, created_at: '2026-01-01T00:00:00Z' },
      }),
    )
  }, DM)
  await page.goto('/')
  await page.waitForFunction(async () => (await indexedDB.databases()).some((d) => d.name === 'dnd-codex'))
  await page.evaluate(
    async ([cid, extra]) => {
      await new Promise<void>((res, rej) => {
        const r = indexedDB.open('dnd-codex')
        r.onerror = () => rej(r.error)
        r.onsuccess = () => {
          const tx = r.result.transaction(['campaigns', 'syncState'], 'readwrite')
          const t = '2026-01-01T00:00:00Z'
          tx.objectStore('campaigns').put({ id: cid, name: 'Friday Heroes', role: 'dm', color: '#a33', createdAt: t, updatedAt: t, ...(extra as object) })
          tx.objectStore('syncState').put({ campaignId: cid, cursor: t })
          tx.oncomplete = () => res()
          tx.onerror = () => rej(tx.error)
        }
      })
    },
    [CAMP, campaign] as const,
  )
  await page.goto(`/#/campaign/${CAMP}`)
  const toggle = page.locator('.ov-duo').getByRole('button', { name: 'Voice', exact: true })
  await expect(toggle).toBeVisible()
  if ((await toggle.getAttribute('aria-expanded')) !== 'true') await toggle.click()
  return mock
}

const card = (page: Page) => page.locator('.ov-duo')
const shot = async (page: Page, name: string) => {
  if (!SHOTS) return
  await card(page).scrollIntoViewIfNeeded()
  await card(page).screenshot({ path: `${SHOTS}/${name}.png` })
}

const LINK = { guild_id: GUILD, channel_id: CHANNEL, guild_name: 'Friday table', channel_name: 'game-night' }

for (const size of [
  { name: 'desktop', width: 1280, height: 900 },
  { name: 'phone', width: 375, height: 812 },
]) {
  test.describe(`Discord voice settings, ${size.name}`, () => {
    test.use({ viewport: { width: size.width, height: size.height } })

    test('not linked, then a code, then linked, then unlinked', async ({ page }) => {
      const mock = await open(page)
      await expect(card(page).getByRole('button', { name: 'Link Discord' })).toBeVisible()
      await shot(page, `${size.name}-1-not-linked`)

      await card(page).getByRole('button', { name: 'Link Discord' }).click()
      await expect(card(page).getByText('K7MQ-2F9T', { exact: true })).toBeVisible()
      await expect(card(page).getByText('/link code:K7MQ-2F9T channel:#your-channel')).toBeVisible()
      await expect(card(page).getByRole('link', { name: 'Add the bot to your server' })).toHaveAttribute(
        'href',
        /client_id=123456789012345678&scope=bot%20applications\.commands&permissions=1049600/,
      )
      expect(mock.rpc).toBe(1)
      await shot(page, `${size.name}-2-code`)

      // The server manager redeems the code; the app notices within a few seconds.
      mock.link = LINK
      await expect(card(page).getByText('game-night · Friday table')).toBeVisible({ timeout: 10_000 })
      await expect(card(page).getByRole('link', { name: 'Join voice' })).toHaveAttribute('href', `https://discord.com/channels/${GUILD}/${CHANNEL}`)
      await shot(page, `${size.name}-3-linked`)

      await card(page).getByRole('button', { name: 'Unlink' }).click()
      await expect(card(page).getByRole('button', { name: 'Link Discord' })).toBeVisible()
      expect(mock.deletes[0]).toContain(`campaign_id=eq.${CAMP}`)
    })

    test('an old pasted link asks to be linked again, and a verified one clears it', async ({ page }) => {
      const mock = await open(page, { discordGuildId: GUILD, discordVoiceChannelId: CHANNEL })
      await expect(card(page).getByText('Link this campaign again.', { exact: false })).toBeVisible()
      await expect(card(page).getByRole('button', { name: 'Unlink' })).toBeVisible()
      await shot(page, `${size.name}-4-old-link`)

      mock.link = LINK
      await page.evaluate(() => window.dispatchEvent(new Event('focus')))
      await expect(card(page).getByText('game-night · Friday table')).toBeVisible()
      // The old fields are gone, so unlinking can't bring the old link back.
      await card(page).getByRole('button', { name: 'Unlink' }).click()
      await expect(card(page).getByRole('button', { name: 'Link Discord' })).toBeVisible()
      await expect(card(page).getByText('Link this campaign again.', { exact: false })).toHaveCount(0)
    })
  })
}

test('signed out, the card says to sign in and sync instead of offering to link', async ({ page }) => {
  await page.goto('/#/')
  await page.getByRole('button', { name: 'Start a campaign' }).click()
  await page.getByPlaceholder('Curse of the Shattered Crown').fill('Signed out')
  await page.getByRole('button', { name: 'Create', exact: true }).click()
  await expect(page.getByText('sign in and turn on sync for this campaign', { exact: false })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Link Discord' })).toHaveCount(0)
})
