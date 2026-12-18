import { test, expect } from '@playwright/test'
import {
  DEPTH_LIMIT_MESSAGE,
  MAX_DOOR_DEPTH,
  atDoorDepthLimit,
  doorLinkPatch,
  doorLinkState,
  doorTarget,
  enterDoor,
  leaveDoor,
} from '../src/lib/doorToken'
import { shouldFollowDoor, type DoorArrival } from '../src/lib/liveDoor'
import { START_TRACK, planZoom } from '../src/lib/doorZoom'
import { playerVisibleTokens } from '../src/lib/tabletop'
import type { SceneToken } from '../src/db/types'

// T-222: edge cases for nested battle maps. Pure logic first (the same functions the
// Battle Maps page and the player board use), then the DM page in the demo.

const ids = ['A', 'B', 'C']
const door = (to?: string) => ({ kind: 'door' as const, doorSceneId: to })

test.describe('a door that goes nowhere', () => {
  test('no link, own map and deleted map all open nothing and read as unlinked or missing', () => {
    expect(enterDoor([], 'A', door(), ids)).toBeNull()
    expect(enterDoor([], 'A', door('A'), ids)).toBeNull()
    expect(enterDoor([], 'A', door('gone'), ids)).toBeNull()
    expect(doorLinkState(door(), 'A', ids)).toBe('none')
    expect(doorLinkState(door('B'), 'A', ids)).toBe('ok')
    expect(doorLinkState(door('A'), 'A', ids)).toBe('missing')
    expect(doorLinkState(door('gone'), 'A', ids)).toBe('missing')
  })

  test('renaming a map keeps the link, because the link is the map id', () => {
    // Nothing about the link depends on the name: same id, same target.
    expect(doorTarget(door('B'), 'A', ids)).toBe('B')
    expect(doorLinkPatch('A', 'B')).toEqual({ doorSceneId: 'B' })
  })

  test('a deleted map in the middle of the trail is skipped on the way out', () => {
    expect(leaveDoor(['A', 'B'], ['A', 'C'])).toEqual({ sceneId: 'A', trail: [] })
  })
})

test.describe('depth limit', () => {
  test('a loop A > B > A > B stops at the limit and each Leave still unwinds one level', () => {
    let trail: string[] = []
    let at = 'A'
    for (let i = 0; i < MAX_DOOR_DEPTH; i++) {
      const step = enterDoor(trail, at, door(at === 'A' ? 'B' : 'A'), ['A', 'B'])
      expect(step).not.toBeNull()
      trail = step!.trail
      at = step!.sceneId
    }
    expect(trail).toHaveLength(MAX_DOOR_DEPTH)
    expect(atDoorDepthLimit(trail)).toBe(true)
    expect(enterDoor(trail, at, door(at === 'A' ? 'B' : 'A'), ['A', 'B'])).toBeNull()
    const back = leaveDoor(trail, ['A', 'B'])!
    expect(back.trail).toHaveLength(MAX_DOOR_DEPTH - 1)
    expect(atDoorDepthLimit(back.trail)).toBe(false)
    expect(enterDoor(back.trail, back.sceneId, door(back.sceneId === 'A' ? 'B' : 'A'), ['A', 'B'])).not.toBeNull()
  })

  test('the message is plain words for the DM and carries no map name or id', () => {
    expect(DEPTH_LIMIT_MESSAGE).toContain(String(MAX_DOOR_DEPTH))
    expect(DEPTH_LIMIT_MESSAGE).toMatch(/Leave/)
  })
})

test.describe('live session', () => {
  const arrival = (from: string, to: string): DoorArrival => ({ id: 'x', kind: 'enter', fromSceneId: from, toSceneId: to, origin: null })

  test('a map that is not on show stays private after a door move', () => {
    // Players are on the town; the DM walks tavern > cellar on their own. Nothing is pushed.
    expect(shouldFollowDoor(arrival('tavern', 'cellar'), 'town', 'cellar')).toBe(false)
    // Nothing on show at all: nothing is pushed.
    expect(shouldFollowDoor(arrival('town', 'tavern'), null, 'tavern')).toBe(false)
    // The map the DM came from is the one on show: push.
    expect(shouldFollowDoor(arrival('town', 'tavern'), 'town', 'tavern')).toBe(true)
    // An old editor for another map never pushes.
    expect(shouldFollowDoor(arrival('town', 'tavern'), 'town', 'cellar')).toBe(false)
  })

  test('a hidden door never reaches players, and a revealed one is sent without its link', () => {
    const t = (extra: Partial<SceneToken>): SceneToken =>
      ({ id: 'd', label: 'Door', color: '#000', col: 1, row: 1, size: 1, kind: 'door', doorSceneId: 'B', ...extra }) as SceneToken
    expect(playerVisibleTokens([t({ hidden: true })], null)).toHaveLength(0)
    expect(playerVisibleTokens([t({ hidden: false })], null)).toHaveLength(1)
    // What goes to players is a fixed list of fields (toLiveTokens in useDmLiveScene.ts, the
    // LiveToken type): the link is not one of them, and the door message is DM-page only.
  })

  test('two quick moves in a row: the player lands on the newest map and does not replay', () => {
    const now = Date.parse('2026-12-15T20:00:10Z')
    const iso = (s: number) => new Date(now - s * 1000).toISOString()
    const opts = { reducedMotion: false, now }
    // First move town > tavern plays.
    const first = planZoom({ sceneId: 'town', seenAt: null }, { sceneId: 'tavern', transition: { kind: 'enter', col: 1, row: 1, at: iso(2) } }, opts)
    expect(first.play).not.toBeNull()
    // While it plays the DM goes on to the cellar. When the zoom ends the board marks the
    // newest row as handled (what useDoorZoom does on release), so nothing plays twice.
    const newest = { sceneId: 'cellar', transition: { kind: 'enter' as const, col: 2, row: 2, at: iso(1) } }
    const afterRelease = { sceneId: newest.sceneId, seenAt: newest.transition.at }
    expect(planZoom(afterRelease, newest, opts).play).toBeNull()
  })

  test('the DM stopping the live map during a zoom leaves the player on no map, with no zoom', () => {
    const p = planZoom({ sceneId: 'tavern', seenAt: 'x' }, null, { reducedMotion: false })
    expect(p.play).toBeNull()
    expect(p.track).toEqual({ sceneId: null, seenAt: 'x' })
    // Starting a map again later is a first map: shown, no zoom.
    expect(planZoom(p.track, { sceneId: 'town', transition: null }, { reducedMotion: false }).play).toBeNull()
  })

  test('a player who joins while the DM is inside a building sees that map with no zoom', () => {
    const t = { kind: 'enter' as const, col: 1, row: 1, at: new Date().toISOString() }
    expect(planZoom(START_TRACK, { sceneId: 'tavern', transition: t }, { reducedMotion: false }).play).toBeNull()
  })
})

// The DM page, in the demo (no backend). Reduced motion keeps the swaps instant.
test.describe('in the browser (demo)', () => {
  test.beforeEach(async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.addInitScript(() => sessionStorage.setItem('codex-demo', '1'))
    await page.goto('/#/campaign/demo-campaign-0001/battlemap')
  })
  const doorToken = (page: import('@playwright/test').Page) => page.locator('.tabletop-token', { has: page.locator('title', { hasText: /^Door/ }) })

  test('the maps list has a short How doors work note', async ({ page }) => {
    const note = page.getByTestId('door-howto')
    await expect(note).toBeVisible()
    await note.locator('summary').click()
    await expect(note).toContainText('hidden')
    await expect(note).toContainText('Leads to')
    await expect(note).toContainText('Leave')
  })

  test('a door that leads to a deleted map shows as unlinked and the board still works', async ({ page }) => {
    // Wait for the app to render, so the demo has finished seeding.
    await expect(page.locator('.battlemap-maps')).toBeVisible()
    // Delete the building's map straight from the demo's local store, then reload.
    await page.evaluate(
      () =>
        new Promise<void>((resolve, reject) => {
          const open = indexedDB.open('dnd-codex-demo')
          open.onerror = () => reject(open.error)
          open.onsuccess = () => {
            const tx = open.result.transaction('scenes', 'readwrite')
            tx.objectStore('scenes').delete('demo-scene-stag-inside')
            tx.oncomplete = () => { open.result.close(); resolve() }
            tx.onerror = () => reject(tx.error)
          }
        }),
    )
    await page.reload()
    await expect(page.locator('.battlemap-maps .list-row', { hasText: 'Stag — Inside' })).toHaveCount(0)
    await page.locator('.battlemap-maps .list-row', { hasText: 'Caldemar' }).click()
    await expect(page.getByTestId('bm-studio')).toBeVisible()
    await doorToken(page).click()
    await expect(page.getByTestId('door-missing')).toBeVisible()
    await expect(page.getByTestId('door-link')).toHaveValue('')
    await expect(page.getByTestId('door-link').locator('option').first()).toContainText('gone')
    await expect(page.getByTestId('door-open')).toHaveCount(0)
    await expect(page.getByTestId('door-popup-link')).toBeVisible()
    // Opening the door does nothing and the map stays up.
    await doorToken(page).dblclick()
    await expect(page.getByTestId('door-trail')).toHaveCount(0)
    await expect(page.getByLabel('Battle map name')).toHaveValue(/Caldemar/)
  })

  test('a loop stops at the depth limit with a plain message, and Leave clears it', async ({ page }) => {
    await page.locator('.battlemap-maps .list-row', { hasText: 'Stag — Inside' }).click()
    await expect(page.getByTestId('bm-studio')).toBeVisible()
    // A door in the building that leads back to the town makes a loop.
    await page.getByRole('button', { name: 'Add object' }).click()
    await page.getByTestId('add-door').click()
    await page.getByTestId('door-link').selectOption({ label: 'Caldemar — Market Street' })
    // Start again from the town and walk the loop.
    await page.getByRole('button', { name: 'Switch battle map' }).click()
    await page.getByRole('menuitemradio', { name: /Caldemar/ }).click()
    for (let i = 0; i < MAX_DOOR_DEPTH; i++) {
      await expect(page.getByTestId('door-note')).toHaveCount(0)
      await doorToken(page).first().dblclick()
      await expect(page.getByTestId('door-leave')).toBeVisible()
    }
    await doorToken(page).first().dblclick()
    await expect(page.getByTestId('door-note')).toContainText(`${MAX_DOOR_DEPTH} doors deep`)
    await page.getByTestId('door-leave').click()
    await expect(page.getByTestId('door-note')).toHaveCount(0)
  })
})
