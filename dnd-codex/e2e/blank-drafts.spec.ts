import type { Page } from '@playwright/test'
import { test, expect } from './fixtures'

// T-125: a "New …" sheet nobody fills in is never kept (and never synced).

/** Every record in one Dexie store, read straight from IndexedDB. */
function rows(page: Page, store: string): Promise<{ id: string; name?: string; title?: string }[]> {
  return page.evaluate(
    (s) =>
      new Promise((resolve, reject) => {
        const open = indexedDB.open('dnd-codex')
        open.onerror = () => reject(open.error)
        open.onsuccess = () => {
          const req = open.result.transaction(s, 'readonly').objectStore(s).getAll()
          req.onsuccess = () => {
            resolve(req.result)
            open.result.close()
          }
        }
      }),
    store,
  )
}

async function newCampaign(page: Page): Promise<string> {
  await page.goto('/#/')
  await page.getByRole('button', { name: 'Start a campaign' }).click()
  await page.getByPlaceholder('Curse of the Shattered Crown').fill(`Blank ${Date.now()}`)
  await page.getByRole('button', { name: 'Create', exact: true }).click()
  await expect(page).toHaveURL(/#\/campaign\/[^/]+/)
  return new URL(page.url()).hash.split('/')[2]
}

// Where each kind is created from. `store` is the Dexie table the record lands in.
const KINDS = [
  { kind: 'session', path: 'sessions', button: 'New Session', store: 'sessions' },
  { kind: 'NPC', path: 'npcs', button: 'New NPC', store: 'npcs' },
  { kind: 'location', path: 'locations', button: 'New Location', store: 'locations' },
  { kind: 'item', path: 'items', button: 'New Item', store: 'items' },
  { kind: 'note', path: 'notes', button: 'New Note', store: 'notes' },
  { kind: 'roll table', path: 'tables', button: 'New Table', store: 'rollTables' },
  { kind: 'timeline event', path: 'timeline', button: 'New event', store: 'timelineEvents' },
  { kind: 'family', path: 'families', button: 'New family', store: 'families' },
  { kind: 'race group', path: 'races', button: 'New group', store: 'raceGroups' },
  { kind: 'battle map', path: 'battlemap', button: 'New Battle Map', store: 'scenes' },
]

test.describe('blank drafts are not kept (T-125)', () => {
  for (const k of KINDS) {
    test(`a blank ${k.kind} is removed when you leave it`, async ({ page }) => {
      const cid = await newCampaign(page)
      await page.goto(`/#/campaign/${cid}/${k.path}`)
      await page.getByRole('button', { name: k.button }).first().click()
      // Give a debounced editor save time to fire (it writes the same blank values back).
      await page.waitForTimeout(1200)
      expect(await rows(page, k.store)).toHaveLength(1)

      await page.goto(`/#/campaign/${cid}`)
      await expect.poll(() => rows(page, k.store), { timeout: 15000 }).toHaveLength(0)
    })
  }

  test('typing content keeps the record, and clearing it later does not delete it', async ({ page }) => {
    const cid = await newCampaign(page)
    await page.goto(`/#/campaign/${cid}/npcs`)
    await page.getByRole('button', { name: 'New NPC' }).first().click()
    const name = page.locator('input.input').first()
    await name.fill('Brenna the Innkeeper')
    await expect.poll(async () => (await rows(page, 'npcs'))[0]?.name).toBe('Brenna the Innkeeper')

    await page.goto(`/#/campaign/${cid}`)
    await page.waitForTimeout(500)
    expect(await rows(page, 'npcs')).toHaveLength(1)

    // Reopen, empty the name, leave: the saved record stays.
    await page.goto(`/#/campaign/${cid}/npcs`)
    await page.getByText('Brenna the Innkeeper').first().click()
    await page.locator('input.input').first().fill('')
    await page.waitForTimeout(1000)
    await page.goto(`/#/campaign/${cid}`)
    await page.waitForTimeout(500)
    expect(await rows(page, 'npcs')).toHaveLength(1)
  })

  test('an existing record is not purged by a later blank draft', async ({ page }) => {
    const cid = await newCampaign(page)
    await page.goto(`/#/campaign/${cid}/notes`)
    await page.getByRole('button', { name: 'New Note' }).first().click()
    // By name: the board, with its search box, shows for a moment before the writing page (T-214).
    await page.getByRole('textbox', { name: 'Title', exact: true }).fill('Keep me')
    await expect.poll(async () => (await rows(page, 'notes'))[0]?.title).toBe('Keep me')
    await page.getByRole('button', { name: 'All notes' }).click()
    await page.getByRole('button', { name: 'New Note' }).first().click()
    await page.waitForTimeout(800)
    await page.goto(`/#/campaign/${cid}`)
    await expect.poll(() => rows(page, 'notes')).toHaveLength(1)
    expect((await rows(page, 'notes'))[0].title).toBe('Keep me')
  })

  test('a blank draft never reaches the sync outbox; it queues once it has content', async ({ page, supabaseRequests }) => {
    const cid = await newCampaign(page)
    // Let the app finish its startup sync-state load, which resets the synced set.
    await page.waitForTimeout(1000)
    const result = await page.evaluate(async (campaignId) => {
      // Same module instances the app uses (Vite serves each source file at one URL).
      const load = (u: string) => import(/* @vite-ignore */ u)
      const repo = await load('/src/db/repo.ts')
      const q = await load('/src/lib/syncQueue.ts')
      const { db } = await load('/src/db/db.ts')
      q.addSyncedCampaign(campaignId)
      const before = await db.pending.count()
      const npc = await repo.createNPC(campaignId, {}, { draft: true })
      await repo.updateNPC(npc.id, { name: 'New NPC', role: '' })
      const blank = (await db.pending.count()) - before
      await repo.updateNPC(npc.id, { name: 'Gareth' })
      const filled = (await db.pending.count()) - before
      q.removeSyncedCampaign(campaignId)
      return { blank, filled }
    }, cid)
    expect(result).toEqual({ blank: 0, filled: 1 })
    expect(supabaseRequests.filter((u) => u.includes('/records'))).toHaveLength(0)
  })

  test('a blank draft that another record points at is kept, not deleted', async ({ page }) => {
    const cid = await newCampaign(page)
    await page.goto(`/#/campaign/${cid}/timeline`)
    const threadId = await page.evaluate(async (campaignId) => {
      const load = (u: string) => import(/* @vite-ignore */ u)
      const repo = await load('/src/db/repo.ts')
      const thread = await repo.createPlotThread(campaignId, {}, { draft: true })
      await repo.createTimelineEvent(campaignId, { title: 'The siege', threadId: thread.id })
      return thread.id as string
    }, cid)
    await page.goto(`/#/campaign/${cid}`)
    await page.waitForTimeout(2500) // past the purge delay
    const threads = await rows(page, 'plotThreads')
    expect(threads.map((t) => t.id)).toContain(threadId)
  })

  test('content that is saved just after leaving still keeps the record', async ({ page }) => {
    const cid = await newCampaign(page)
    await page.goto(`/#/campaign/${cid}/npcs`)
    const id = await page.evaluate(async (campaignId) => {
      const load = (u: string) => import(/* @vite-ignore */ u)
      const repo = await load('/src/db/repo.ts')
      return (await repo.createNPC(campaignId, {}, { draft: true })).id as string
    }, cid)
    await page.goto(`/#/campaign/${cid}`) // leave at once
    await page.waitForTimeout(400) // an editor's debounced save lands after the route change
    await page.evaluate(async (npcId) => {
      const load = (u: string) => import(/* @vite-ignore */ u)
      const repo = await load('/src/db/repo.ts')
      await repo.updateNPC(npcId, { name: 'Late save' })
    }, id)
    await page.waitForTimeout(2500)
    expect((await rows(page, 'npcs')).map((n) => n.name)).toEqual(['Late save'])
  })

  test('a record made from a template is kept even if you do not edit it', async ({ page }) => {
    const cid = await newCampaign(page)
    await page.goto(`/#/campaign/${cid}/npcs`)
    await page.evaluate(async (campaignId) => {
      const load = (u: string) => import(/* @vite-ignore */ u)
      const repo = await load('/src/db/repo.ts')
      await repo.createNpcFromTemplate(campaignId, { role: 'Guard', description: 'Stern.' })
    }, cid)
    await page.goto(`/#/campaign/${cid}`)
    await page.waitForTimeout(2500)
    expect(await rows(page, 'npcs')).toHaveLength(1)
  })

  test('the player notebook: a blank New entry is removed, a titled one stays', async ({ page }) => {
    const cid = 'bd-player'
    await page.goto('/')
    await page.waitForFunction(async () => (await indexedDB.databases()).some((d) => d.name === 'dnd-codex'))
    await page.evaluate(async (id) => {
      const t = '2026-11-27T12:00:00Z'
      await new Promise<void>((res, rej) => {
        const r = indexedDB.open('dnd-codex')
        r.onerror = () => rej(r.error)
        r.onsuccess = () => {
          const tx = r.result.transaction('campaigns', 'readwrite')
          tx.objectStore('campaigns').put({ id, name: 'Frozen City', role: 'player', createdAt: t, updatedAt: t })
          tx.oncomplete = () => res()
        }
      })
    }, cid)
    await page.goto(`/#/player/${cid}`)
    await page.getByTestId('nb-new').click()
    await page.getByTestId('nb-new-quests').click()
    await page.waitForTimeout(1200) // the editor's debounced save writes the same blank values back
    expect(await rows(page, 'playerNotes')).toHaveLength(1)
    await page.goto('/#/')
    await expect.poll(() => rows(page, 'playerNotes'), { timeout: 15000 }).toHaveLength(0)

    await page.goto(`/#/player/${cid}`)
    await page.getByTestId('nb-new').click()
    await page.getByTestId('nb-new-quests').click()
    await page.getByTestId('nb-entry').getByLabel('Title').fill('Free the ferryman')
    await expect.poll(async () => (await rows(page, 'playerNotes'))[0]?.title).toBe('Free the ferryman')
    await page.goto('/#/')
    await page.waitForTimeout(2500)
    expect(await rows(page, 'playerNotes')).toHaveLength(1)
  })
})
