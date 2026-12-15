import { test, expect } from '@playwright/test'
import { moveParty } from '../src/lib/doorParty'
import { playerVisibleTokens } from '../src/lib/tabletop'
import { DEMO_SNAPSHOT } from '../src/data/demoSeed'
import type { Scene, SceneToken } from '../src/db/types'

const DEMO_SCENES = DEMO_SNAPSHOT.scenes as Scene[]

// T-221: the party's tokens go through a door with the DM. Pure logic on the demo maps.

const grid = { cellPx: 70, offsetX: 0, offsetY: 0, show: true, color: '#000' }
const tk = (id: string, col: number, row: number, extra: Partial<SceneToken> = {}): SceneToken =>
  ({ id, label: id, color: '#fff', col, row, size: 1, ...extra })
const scene = (id: string, tokens: SceneToken[], width = 770, height = 560): Scene =>
  ({ id, campaignId: 'c', name: id, imageId: null, width, height, grid, tokens, createdAt: '', updatedAt: '' }) as Scene

const town = () => scene('town', [
  tk('vara', 1, 6, { kind: 'character' }),
  tk('pip', 2, 6, { kind: 'character' }),
  tk('thug', 3, 6, { kind: 'enemy' }),
  tk('cart', 5, 5, { kind: 'prop' }),
  tk('ghost', 6, 6, { kind: 'character', hidden: true }),
  tk('door', 8, 2, { kind: 'door', hidden: true, doorSceneId: 'inside' }),
  tk('door2', 9, 2, { kind: 'door', doorSceneId: 'elsewhere' }),
])
const inside = () => scene('inside', [tk('bar', 2, 1, { kind: 'prop' })], 560, 420)

test.describe('party through a door', () => {
  test('on enter only the party leaves the town and appears inside', () => {
    const m = moveParty(town(), inside())
    expect(m.moved).toBe(2)
    expect(m.fromTokens.map((t) => t.id)).toEqual(['thug', 'cart', 'ghost', 'door', 'door2'])
    expect(m.toTokens.map((t) => t.id).sort()).toEqual(['bar', 'pip', 'vara'])
  })

  test('with no marked spot the party stands on free cells at the bottom edge', () => {
    const m = moveParty(town(), inside())
    const party = m.toTokens.filter((t) => t.id === 'vara' || t.id === 'pip')
    expect(party.every((t) => t.row === 5)).toBe(true) // 420 / 70 = 6 rows, so the last is 5
    expect(new Set(party.map((t) => t.col)).size).toBe(2)
  })

  test('a door that links back marks the entry: the party stands beside it, not on it', () => {
    const inn = inside()
    inn.tokens.push(tk('back', 4, 5, { kind: 'door', doorSceneId: 'town' }))
    const m = moveParty(town(), inn)
    for (const id of ['vara', 'pip']) {
      const t = m.toTokens.find((x) => x.id === id)!
      expect(Math.max(Math.abs(t.col - 4), Math.abs(t.row - 5))).toBe(1)
    }
  })

  test('on leave the party returns beside the door they came through, on free cells', () => {
    const t0 = town()
    const there = moveParty(t0, inside())
    const back = moveParty(
      { ...inside(), tokens: there.toTokens },
      { ...t0, tokens: there.fromTokens },
    )
    expect(back.moved).toBe(2)
    for (const id of ['vara', 'pip']) {
      const t = back.toTokens.find((x) => x.id === id)!
      expect(Math.max(Math.abs(t.col - 8), Math.abs(t.row - 2))).toBe(1)
    }
    const cells = back.toTokens.map((t) => `${t.col},${t.row}`)
    expect(new Set(cells).size).toBe(cells.length) // nobody stacked on anybody
    expect(back.toTokens.filter((t) => t.id === 'vara')).toHaveLength(1) // no duplicates
    expect(back.fromTokens.map((t) => t.id)).toEqual(['bar'])
  })

  test('a party token already inside is replaced, not duplicated', () => {
    const inn = inside()
    inn.tokens.push(tk('vara', 0, 0, { kind: 'character' }))
    const m = moveParty(town(), inn)
    expect(m.toTokens.filter((t) => t.id === 'vara')).toHaveLength(1)
  })

  test('the door is untouched: a hidden door stays hidden and players never see its link', () => {
    const m = moveParty(town(), inside())
    const door = m.fromTokens.find((t) => t.id === 'door')!
    expect(door).toEqual(town().tokens.find((t) => t.id === 'door'))
    const seen = playerVisibleTokens(m.fromTokens, null)
    expect(seen.find((t) => t.id === 'door')).toBeUndefined()
  })

  test('a full map still places everyone, and a map with no party moves nothing', () => {
    const tiny = scene('tiny', [tk('a', 0, 0, { kind: 'prop' })], 140, 70)
    const m = moveParty(town(), tiny)
    expect(m.toTokens).toHaveLength(3)
    expect(moveParty(inside(), town()).moved).toBe(0)
  })

  test('demo maps: the town party goes into The Gilded Stag, Inside, and back', () => {
    const t0 = DEMO_SCENES.find((s) => s.id === 'demo-scene-town')!
    const i0 = DEMO_SCENES.find((s) => s.id === 'demo-scene-stag-inside')!
    const m = moveParty(t0, i0)
    expect(m.toTokens.map((t) => t.label)).toEqual(expect.arrayContaining(['Vara', 'Pip', 'Bram', 'Bar']))
    expect(m.fromTokens.map((t) => t.label)).toEqual(['Cart', 'Door'])
    const back = moveParty({ ...i0, tokens: m.toTokens }, { ...t0, tokens: m.fromTokens })
    expect(back.toTokens.filter((t) => t.label === 'Vara')).toHaveLength(1)
    expect(back.toTokens.find((t) => t.label === 'Door')!.hidden).toBe(true)
  })
})

test('in the browser: Vara and Pip follow the DM into the tavern and back, once each', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.addInitScript(() => sessionStorage.setItem('codex-demo', '1'))
  await page.goto('/#/campaign/demo-campaign-0001/battlemap')
  await page.locator('.battlemap-maps .list-row', { hasText: 'Caldemar' }).click()
  const named = (n: string) => page.locator('.tabletop-token', { has: page.locator('title', { hasText: new RegExp(`^${n}`) }) })
  await expect(named('Vara')).toHaveCount(1)

  await named('Door').dblclick()
  await expect(page.getByTestId('door-level')).toHaveText(/Gilded Stag/)
  await expect(named('Vara')).toHaveCount(1)
  await expect(named('Pip')).toHaveCount(1)
  await expect(named('Cart')).toHaveCount(0)

  await page.getByTestId('door-leave').click()
  await expect(page.getByTestId('door-trail')).toHaveCount(0)
  await expect(named('Vara')).toHaveCount(1)
  await expect(named('Pip')).toHaveCount(1)
  await expect(named('Cart')).toHaveCount(1)
  await expect(named('Door')).toHaveCount(1)
})
