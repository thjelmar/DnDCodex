import { test, expect } from './fixtures'
import type { Page } from '@playwright/test'
import { resolvePins, togglePin } from '../src/lib/campaignPins'
import type { Campaign } from '../src/db/types'

// Pinned campaigns (T-230): at most one DM and one player campaign at the top of the sidebar.

declare global {
  interface Window {
    // Dev-server module loader added by the init script below (see overview-layout-saved.spec.ts).
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    __load: (path: string) => Promise<any>
  }
}

const campaign = (id: string, over: Partial<Campaign> = {}) => ({ id, archived: false, ...over }) as Campaign

test.describe('pin rules', { tag: '@not-phone' }, () => {
  test('one pin per kind: a new one replaces it, the same one again unpins', () => {
    let pins = togglePin(undefined, 'dm', 'a')
    pins = togglePin(pins, 'player', 'p')
    expect(pins).toEqual({ dm: 'a', player: 'p' })
    pins = togglePin(pins, 'dm', 'b')
    expect(pins).toEqual({ dm: 'b', player: 'p' })
    expect(togglePin(pins, 'dm', 'b')).toEqual({ dm: null, player: 'p' })
  })

  test('archived, missing and wrong-kind campaigns are left out', () => {
    const list = [campaign('a', { archived: true }), undefined, campaign('p', { role: 'player' })]
    expect(resolvePins({ dm: 'a', player: 'p' }, list)).toEqual({ dm: null, player: list[2] })
    expect(resolvePins({ dm: 'gone', player: null }, list)).toEqual({ dm: null, player: null })
    expect(resolvePins({ dm: 'p', player: null }, list).dm).toBeNull()
    expect(resolvePins(undefined, list)).toEqual({ dm: null, player: null })
  })
})

async function seed(page: Page): Promise<void> {
  await page.addInitScript(() => {
    // Absolute address: mobile WebKit can't resolve a root path from an injected script (T-312).
    window.__load = (p: string) => import(/* @vite-ignore */ new URL(p, location.origin).href)
  })
  await page.goto('/#/')
  await expect(page.getByRole('button', { name: 'Start a campaign' })).toBeVisible()
  await page.evaluate(async () => {
    const repo = await window.__load('/src/db/repo.ts')
    await repo.createCampaign({ name: 'Alpha Keep' })
    await repo.createCampaign({ name: 'Beta Vale' })
    await repo.createCampaign({ name: 'Gamma Road', role: 'player' })
  })
}

const outbox = (page: Page) =>
  page.evaluate(async () => {
    const { db } = await window.__load('/src/db/db.ts')
    return (await db.pendingGlobal.toArray()).length
  })

test.describe('pinned campaigns on desktop', { tag: '@not-phone' }, () => {
  test.use({ viewport: { width: 1280, height: 900 } })

  test('pin from Home, replace, survive a reload, show once when open, and drop off when archived or deleted', async ({ page, supabaseRequests }) => {
    await seed(page)
    const sidebar = page.locator('.sidebar')
    const dm = page.getByTestId('pinned-dm')
    const player = page.getByTestId('pinned-player')

    await page.getByRole('button', { name: 'Pin Alpha Keep' }).click()
    await page.getByRole('button', { name: 'Pin Gamma Road' }).click()
    await expect(dm).toContainText('Alpha Keep')
    await expect(player).toContainText('Gamma Road')
    // Pinning didn't open the card.
    await expect(page).toHaveURL(/#\/$/)

    await page.getByRole('button', { name: 'Pin Beta Vale' }).click()
    await expect(dm).toContainText('Beta Vale')
    await expect(dm).not.toContainText('Alpha Keep')
    await expect(page.getByRole('button', { name: 'Pin Alpha Keep' })).toBeVisible()

    await page.reload()
    await expect(dm).toContainText('Beta Vale')
    await expect(player).toContainText('Gamma Road')

    // Pinned pages stay closed until you're in that campaign; the arrow peeks, one at a time.
    await expect(dm.getByRole('link', { name: 'World' })).toHaveCount(0)
    await expect(player.getByRole('link', { name: 'My sheet' })).toHaveCount(0)
    await dm.getByRole('button', { name: 'Show Beta Vale pages' }).click()
    await expect(dm.getByRole('link', { name: 'World' })).toBeVisible()
    await player.getByRole('button', { name: 'Show Gamma Road pages' }).click()
    await expect(dm.getByRole('link', { name: 'World' })).toHaveCount(0)
    await player.getByRole('link', { name: 'Story so far' }).click()
    await expect(page).toHaveURL(/#\/player\/[^/]+\/story$/)
    // In the player campaign: the player's pages only, without Connections.
    await expect(player.getByRole('link', { name: 'My sheet' })).toBeVisible()
    await expect(sidebar.getByRole('link', { name: 'World' })).toHaveCount(0)
    await dm.getByRole('button', { name: 'Show Beta Vale pages' }).click()
    await dm.getByRole('link', { name: 'World' }).click()
    await expect(page).toHaveURL(/#\/campaign\/[^/]+\/notes$/)
    await expect(sidebar.locator('.camp-name', { hasText: 'Beta Vale' })).toHaveCount(1)
    await expect(player.getByRole('link', { name: 'My sheet' })).toHaveCount(0)
    await page.goto('/#/')

    // Archived drops off; deleted drops off; unpin removes.
    await page.evaluate(async () => {
      const repo = await window.__load('/src/db/repo.ts')
      const { db } = await window.__load('/src/db/db.ts')
      const beta = await db.campaigns.filter((c: { name: string }) => c.name === 'Beta Vale').first()
      await repo.updateCampaign(beta.id, { archived: true })
    })
    await expect(dm).toHaveCount(0)
    await player.getByRole('button', { name: 'Unpin Gamma Road' }).click()
    await expect(player).toHaveCount(0)

    await page.getByRole('button', { name: 'Pin Alpha Keep' }).click()
    await expect(dm).toContainText('Alpha Keep')
    await page.evaluate(async () => {
      const repo = await window.__load('/src/db/repo.ts')
      const { db } = await window.__load('/src/db/db.ts')
      const alpha = await db.campaigns.filter((c: { name: string }) => c.name === 'Alpha Keep').first()
      await repo.deleteCampaign(alpha.id)
    })
    await expect(dm).toHaveCount(0)

    // Signed out: nothing reaches Supabase and nothing waits to sync.
    expect(await outbox(page)).toBe(0)
    expect(supabaseRequests).toEqual([])
  })
})

test.describe('pinned campaigns on a phone', () => {
  test.use({ viewport: { width: 375, height: 812 }, hasTouch: true })

  test('pin from Home and reach a page from the menu', async ({ page }) => {
    await seed(page)
    await page.getByRole('button', { name: 'Pin Alpha Keep' }).click()
    await page.getByRole('button', { name: 'Open menu' }).click()
    const dm = page.getByTestId('pinned-dm')
    await dm.getByRole('button', { name: 'Show Alpha Keep pages' }).click()
    await dm.getByRole('link', { name: 'World' }).click()
    await expect(page).toHaveURL(/#\/campaign\/[^/]+\/notes$/)
    // The tap closed the menu.
    await expect(page.locator('.app')).not.toHaveAttribute('data-nav-open', 'true')
  })
})

const openCampaign = (page: Page, name: string) =>
  page.evaluate(async (n) => {
    const { db } = await window.__load('/src/db/db.ts')
    const c = await db.campaigns.filter((x: { name: string }) => x.name === n).first()
    location.hash = `#/${c.role === 'player' ? 'player' : 'campaign'}/${c.id}`
  }, name)

for (const phone of [false, true]) {
  test.describe(`pin from inside a campaign (${phone ? 'phone menu' : 'desktop sidebar'})`, { tag: phone ? [] : '@not-phone' }, () => {
    test.use(phone ? { viewport: { width: 375, height: 812 }, hasTouch: true } : { viewport: { width: 1280, height: 900 } })

    for (const [name, slot, kind] of [['Alpha Keep', 'dm', 'DM'], ['Gamma Road', 'player', 'player']] as const) {
      test(`a ${kind} campaign pins and unpins from the sidebar`, async ({ page }) => {
        await seed(page)
        await openCampaign(page, name)
        if (phone) await page.getByRole('button', { name: 'Open menu' }).click()
        const sidebar = page.locator('.sidebar')
        const block = page.getByTestId(`pinned-${slot}`)
        const pin = sidebar.getByRole('button', { name: `Pin ${name} as your ${kind} campaign`, exact: true })

        await pin.click()
        await expect(block).toContainText(name)
        await expect(sidebar.locator('.camp-name', { hasText: name })).toHaveCount(1)
        // Just the icon on the campaign's row: no "Pinned" heading.
        await expect(sidebar.locator('.sidebar-heading', { hasText: /pinned/i })).toHaveCount(0)

        const unpin = block.getByRole('button', { name: `Unpin ${name} (pinned ${kind} campaign)`, exact: true })
        await expect(unpin).toHaveClass(new RegExp(`pin-${slot}`))
        await expect(unpin).toHaveAttribute('title', `Pinned as your ${kind} campaign. Click to unpin.`)
        await unpin.click()
        await expect(block).toHaveCount(0)
        await expect(pin).toBeVisible()
      })
    }
  })
}

test.describe('switching campaigns', () => {
  test('groups what you run and play, and Home matches', async ({ page }) => {
    await seed(page)
    // A phone keeps the menu closed until you open it (T-312).
    const openMenu = page.getByRole('button', { name: 'Open menu' })
    if (await openMenu.isVisible()) await openMenu.click()
    await page.getByRole('button', { name: 'Switch campaign' }).click()
    const picker = page.getByRole('dialog', { name: 'Switch campaign' })
    await expect(picker.getByRole('heading', { level: 3 })).toHaveText(['You run', 'You play in'])
    await picker.getByRole('button', { name: 'Pin Alpha Keep as your DM campaign' }).click()
    await expect(picker.locator('.switch-row').first()).toContainText('Alpha Keep')
    await picker.getByRole('button', { name: /^Gamma Road/ }).click()
    await expect(page).toHaveURL(/#\/player\/[^/]+$/)
    await expect(page.getByTestId('current-campaign')).toContainText('You play in this')
    await page.goto('/#/')
    await expect(page.locator('.home-seclbl').filter({ hasText: /^You (run|play in)$/ })).toHaveText(['You run', 'You play in'])
    // Nothing but the pinned one is left in the menu: there is no recent list.
    await expect(page.locator('.sidebar .camp-block')).toHaveCount(1)
  })

  test('someone who only plays gets no Game Master tools', async ({ page }) => {
    await page.addInitScript(() => {
      // Absolute address: mobile WebKit can't resolve a root path from an injected script (T-312).
      window.__load = (p: string) => import(/* @vite-ignore */ new URL(p, location.origin).href)
    })
    await page.goto('/#/')
    const sidebar = page.locator('.sidebar')
    await expect(sidebar.getByRole('link', { name: 'Tools' })).toBeVisible()
    await page.evaluate(async () => {
      const repo = await window.__load('/src/db/repo.ts')
      await repo.createCampaign({ name: 'Gamma Road', role: 'player' })
    })
    await expect(sidebar.getByRole('link', { name: 'Tools' })).toHaveCount(0)
    await expect(sidebar.getByRole('link', { name: 'My characters' })).toBeVisible()
    await expect(sidebar.getByRole('button', { name: 'Dice roller' })).toBeVisible()
    // Only the menu changes: the tools page still opens.
    await page.goto('/#/tools/generators')
    await expect(page.getByRole('navigation', { name: 'Tools pages' })).toBeVisible()
  })
})

test.describe('pinned campaigns in the demo', () => {
  test('a demo pin works and lasts only until a reload', async ({ page, supabaseRequests }) => {
    await page.goto('/#/')
    await page.getByRole('button', { name: 'Try the live demo' }).click()
    const pin = page.getByRole('button', { name: /^Pin / }).first()
    await expect(pin).toBeVisible()
    await pin.click()
    await expect(page.locator('[data-testid^="pinned-"]')).toHaveCount(1)
    await page.reload()
    await expect(page.getByRole('button', { name: /^Pin / }).first()).toBeVisible()
    await expect(page.locator('[data-testid^="pinned-"]')).toHaveCount(0)
    expect(supabaseRequests).toEqual([])
  })
})
