import type { Page } from '@playwright/test'
import { test, expect } from './fixtures'

// T-209: the World notes page says what it's for, once, with examples.
// T-124: it is a board of cards that open into a writing page.

async function newCampaign(page: Page) {
  await page.goto('/#/')
  await page.getByRole('button', { name: 'Start a campaign' }).click()
  await page.getByPlaceholder('Curse of the Shattered Crown').fill(`Lore ${Date.now()}`)
  await page.getByRole('button', { name: 'Create', exact: true }).click()
  await expect(page).toHaveURL(/#\/campaign\/[^/]+/)
  return new URL(page.url()).hash.split('/')[2]
}

type Seed = { title: string; body?: string; tags?: string[] }

/** Adds notes through the app's own repo and returns their ids. */
async function seed(page: Page, cid: string, notes: Seed[]) {
  return page.evaluate(
    async ([campaignId, list]) => {
      const load = (u: string) => import(/* @vite-ignore */ u)
      const repo = await load('/src/db/repo.ts')
      const ids: string[] = []
      for (const n of list as Seed[]) ids.push((await repo.createNote(campaignId, n)).id)
      return ids
    },
    [cid, notes] as const,
  )
}

const LORE: Seed[] = [
  { title: 'The Sundering', body: '<p>The shelf fractured.</p>', tags: ['history', 'cataclysm'] },
  { title: 'Vessa', body: '<p>Keeper of tides.</p>', tags: ['Gods'] },
  { title: 'Untagged', body: '<p>Loose thread about tolls.</p>' },
]

const intro = (page: Page) => page.getByText('World notes hold anything about your world')
const titleField = (page: Page) => page.getByRole('textbox', { name: 'Title' })
const cards = (page: Page) => page.locator('.lore-card')

test('an example starts a tagged note with that title, without making a second one', async ({ page }) => {
  const cid = await newCampaign(page)
  await page.goto(`/#/campaign/${cid}/notes`)
  await expect(intro(page)).toHaveCount(1)

  await page.getByRole('button', { name: 'Gods', exact: true }).click()
  await expect(titleField(page)).toHaveValue('Gods')
  await expect(page.getByRole('button', { name: 'Remove Gods' })).toBeVisible()

  // Keep the note, then pick the same example again from the board.
  await titleField(page).fill('gods')
  await page.getByRole('button', { name: 'All notes' }).click()
  await expect(intro(page)).toHaveCount(1)
  await page.getByRole('button', { name: 'Start from Gods' }).click()
  await expect(titleField(page)).toHaveValue('gods')
  await page.getByRole('button', { name: 'All notes' }).click()
  await expect(cards(page)).toHaveCount(1)
})

test('an example reuses a tag the campaign already has, whatever its case', async ({ page }) => {
  const cid = await newCampaign(page)
  await seed(page, cid, [{ title: 'Old war', tags: ['history', 'plot hook'] }])
  await page.goto(`/#/campaign/${cid}/notes`)

  await page.getByRole('button', { name: 'Start from History' }).click()
  await expect(page.getByRole('button', { name: 'Remove history' })).toBeVisible()
  await titleField(page).fill('Before the war')
  await page.getByRole('button', { name: 'All notes' }).click()

  await page.getByRole('button', { name: 'Start from Plot hooks' }).click()
  await expect(page.getByRole('button', { name: 'Remove plot hook' })).toBeVisible()
})

test('cards show tags, and the tag filter and search narrow the board', async ({ page }) => {
  const cid = await newCampaign(page)
  await seed(page, cid, LORE)
  await page.goto(`/#/campaign/${cid}/notes`)
  await expect(cards(page)).toHaveCount(3)
  const sundering = cards(page).filter({ hasText: 'The Sundering' })
  await expect(sundering.getByRole('link')).toHaveText(['history', 'cataclysm'])
  await expect(sundering).toContainText('The shelf fractured.')
  await expect(sundering).toContainText('DM only')

  const filter = page.getByRole('group', { name: 'Filter by tag' })
  await filter.getByRole('button', { name: 'Gods' }).click()
  await expect(cards(page)).toHaveCount(1)
  await filter.getByRole('button', { name: 'All' }).click()

  const search = page.getByRole('searchbox', { name: 'Search notes' })
  await search.fill('tolls') // body text
  await expect(cards(page)).toContainText(['Untagged'])
  await expect(cards(page)).toHaveCount(1)
  await search.fill('CATACLYSM') // tag
  await expect(cards(page)).toContainText(['The Sundering'])
  await search.fill('nothing like this')
  await page.getByRole('button', { name: 'Show all notes' }).click()
  await expect(cards(page)).toHaveCount(3)

  // A tag on a card still opens the tag browser.
  await sundering.getByRole('link', { name: 'cataclysm' }).click()
  await expect(page).toHaveURL(/\/tags\?tag=cataclysm/)
})

test('a ?sel= link opens the note, and Back and previous/next move around', async ({ page }) => {
  const cid = await newCampaign(page)
  const [sundering] = await seed(page, cid, LORE)
  await page.goto(`/#/campaign/${cid}/notes?sel=${sundering}`)
  await expect(titleField(page)).toHaveValue('The Sundering')

  await page.getByRole('button', { name: 'All notes' }).click()
  await expect(cards(page)).toHaveCount(3)

  await cards(page).filter({ hasText: 'The Sundering' }).click()
  await expect(titleField(page)).toHaveValue('The Sundering')
  await page.getByRole('button', { name: 'Next note' }).click()
  await expect(titleField(page)).toHaveValue('Untagged')
  await page.goBack()
  await expect(cards(page)).toHaveCount(3)
})

test('text typed just before leaving a note is saved', async ({ page }) => {
  const cid = await newCampaign(page)
  await seed(page, cid, [{ title: 'Draft' }])
  await page.goto(`/#/campaign/${cid}/notes`)
  await cards(page).click()
  await titleField(page).fill('Renamed at once')
  await page.getByRole('button', { name: 'All notes' }).click()
  await expect(cards(page)).toContainText(['Renamed at once'])
})

test('deleting a note asks first, then returns to the board', async ({ page }) => {
  const cid = await newCampaign(page)
  await seed(page, cid, LORE)
  await page.goto(`/#/campaign/${cid}/notes`)
  await cards(page).filter({ hasText: 'Vessa' }).click()
  await page.getByRole('button', { name: 'Delete note' }).click()
  await page.getByRole('button', { name: 'Delete', exact: true }).click()
  await expect(cards(page)).toHaveCount(2)
  await expect(page.getByText('Vessa')).toHaveCount(0)
})

test('a signed-in DM can share a note with players and push changes from its page', async ({ page }) => {
  // A fake session and backend: nothing leaves the browser.
  await page.addInitScript(() => {
    const user = { id: '33333333-3333-4333-8333-333333333333', aud: 'authenticated', role: 'authenticated', email: 'dm@example.test', app_metadata: {}, user_metadata: {}, created_at: '2026-01-01T00:00:00Z' }
    localStorage.setItem(
      'sb-e2e-placeholder-auth-token',
      JSON.stringify({ access_token: 'e2e-token', refresh_token: 'e2e-refresh', token_type: 'bearer', expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 36000, user }),
    )
  })
  await page.route(/\.supabase\.co\//, (route) => route.fulfill({ status: 200, contentType: 'application/json', body: '[]' }))
  const cid = await newCampaign(page)
  const [id] = await seed(page, cid, [{ title: 'The Sundering', body: '<p>The shelf fractured.</p>' }])
  await page.goto(`/#/campaign/${cid}/notes?sel=${id}`)

  await page.getByRole('button', { name: 'Share with players' }).click()
  await page.getByRole('button', { name: 'Share 1 section' }).click()
  await expect(page.getByText('up to date')).toBeVisible()

  await titleField(page).fill('The Sundering, retold')
  await page.getByRole('button', { name: 'Push changes', exact: true }).click()
  await expect(page.getByText('up to date')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Stop sharing' })).toBeVisible()

  await page.setViewportSize({ width: 390, height: 844 })
  await page.getByRole('button', { name: 'All notes' }).click()
  await expect(cards(page)).toContainText(['Shared with players'])
})

test('a tag saved with a leading # shows as a plain label and still filters (T-211)', async ({ page }) => {
  const cid = await newCampaign(page)
  await seed(page, cid, [{ title: 'Old war', tags: ['#ancient'] }, { title: 'Vessa', tags: ['Gods'] }])
  await page.goto(`/#/campaign/${cid}/notes`)

  await page.getByRole('group', { name: 'Filter by tag' }).getByRole('button', { name: 'ancient', exact: true }).click()
  await expect(cards(page)).toHaveCount(1)
  await cards(page).getByRole('link', { name: 'ancient', exact: true }).click()

  await expect(page).toHaveURL(/\/tags\?tag=%23ancient/)
  await expect(page.getByRole('heading', { level: 2 })).toHaveText(/^ancient/)
  await expect(page.getByText('Old war')).toBeVisible()
  await page.getByRole('link', { name: '← All tags' }).click()
  await expect(page.locator('.tag-label', { hasText: 'ancient' })).toHaveText(/^ancient\s*1$/)
})
