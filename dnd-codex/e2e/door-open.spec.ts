import { test, expect } from '@playwright/test'
import { doorTarget, enterDoor, leaveDoor } from '../src/lib/doorToken'

// T-218: the DM opens a door's linked map and leaves back out. Pure logic here; the
// zoom and buttons are checked in the browser test below.

const ids = ['town', 'tavern', 'cellar']
const door = (to?: string) => ({ kind: 'door' as const, doorSceneId: to })

test.describe('opening a door', () => {
  test('a linked door opens its map and puts the current map on the trail', () => {
    expect(enterDoor([], 'town', door('tavern'), ids)).toEqual({ sceneId: 'tavern', trail: ['town'] })
  })

  test('a door with no link does nothing', () => {
    expect(enterDoor([], 'town', door(), ids)).toBeNull()
    expect(doorTarget(door(''), 'town', ids)).toBeNull()
  })

  test('a link to its own map, or to a deleted map, does nothing', () => {
    expect(enterDoor([], 'town', door('town'), ids)).toBeNull()
    expect(enterDoor([], 'town', door('gone'), ids)).toBeNull()
  })

  test('a token that is not a door does nothing', () => {
    expect(enterDoor([], 'town', { kind: 'npc', doorSceneId: 'tavern' }, ids)).toBeNull()
  })
})

test.describe('leaving', () => {
  test('town > tavern > cellar opens and leaves one level at a time', () => {
    const a = enterDoor([], 'town', door('tavern'), ids)!
    const b = enterDoor(a.trail, a.sceneId, door('cellar'), ids)!
    expect(b).toEqual({ sceneId: 'cellar', trail: ['town', 'tavern'] })
    const c = leaveDoor(b.trail, ids)!
    expect(c).toEqual({ sceneId: 'tavern', trail: ['town'] })
    expect(leaveDoor(c.trail, ids)).toEqual({ sceneId: 'town', trail: [] })
  })

  test('with nowhere to go back to, leave does nothing', () => {
    expect(leaveDoor([], ids)).toBeNull()
  })

  test('a deleted map on the trail is skipped', () => {
    expect(leaveDoor(['town', 'gone'], ids)).toEqual({ sceneId: 'town', trail: [] })
    expect(leaveDoor(['gone'], ids)).toBeNull()
  })

  test('a cycle (A links B, B links A) opens and leaves without breaking', () => {
    const toB = enterDoor([], 'A', door('B'), ['A', 'B'])!
    const toA = enterDoor(toB.trail, 'B', door('A'), ['A', 'B'])!
    expect(toA).toEqual({ sceneId: 'A', trail: ['A', 'B'] })
    const back1 = leaveDoor(toA.trail, ['A', 'B'])!
    expect(back1).toEqual({ sceneId: 'B', trail: ['A'] })
    expect(leaveDoor(back1.trail, ['A', 'B'])).toEqual({ sceneId: 'A', trail: [] })
  })
})

test.describe('in the browser (demo town)', () => {
  test('double-click the door: zoom into the tavern; Leave goes back to the town', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.addInitScript(() => sessionStorage.setItem('codex-demo', '1'))
    await page.goto('/#/campaign/demo-campaign-0001/battlemap')
    await page.locator('.battlemap-maps .list-row', { hasText: 'Caldemar' }).click()
    await expect(page.getByTestId('bm-studio')).toBeVisible()
    await expect(page.getByTestId('door-trail')).toHaveCount(0)

    await page.locator('.tabletop-token', { has: page.locator('title', { hasText: /^Door/ }) }).dblclick()
    await expect(page.getByTestId('door-level')).toHaveText(/Gilded Stag/)
    await expect(page.getByTestId('door-leave')).toBeVisible()
    await expect(page.getByTestId('door-leave')).toContainText('Leave')

    await expect(page.locator('.door-clip')).toHaveCount(0) // the zoom has finished
    await page.getByTestId('door-leave').click()
    await expect(page.getByTestId('door-trail')).toHaveCount(0)
    await expect(page.getByLabel('Battle map name')).toHaveValue(/Caldemar/)
  })

  test('reduced motion swaps the map with no animation', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.addInitScript(() => sessionStorage.setItem('codex-demo', '1'))
    await page.goto('/#/campaign/demo-campaign-0001/battlemap')
    await page.locator('.battlemap-maps .list-row', { hasText: 'Caldemar' }).click()
    await page.locator('.tabletop-token', { has: page.locator('title', { hasText: /^Door/ }) }).dblclick()
    await expect(page.getByTestId('door-level')).toHaveText(/Gilded Stag/)
    expect(await page.getByTestId('bm-zoom').evaluate((el) => el.getAnimations().length)).toBe(0)
  })
})
