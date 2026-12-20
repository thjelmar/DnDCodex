import { test, expect } from './fixtures'
import type { Campaign } from '../src/db/types'
import {
  GM_PLACES,
  PLAYER_PLACES,
  campaignPageLabel,
  groupByRole,
  menuCampaigns,
  placeFor,
  shortName,
  showGmTools,
} from '../src/lib/menu'

// The side menu's rules (T-269). The menu itself is covered by campaign-shell and campaign-pins.

const c = (id: string, over: Partial<Campaign> = {}) => ({ id, name: id, archived: false, ...over }) as Campaign

test('every campaign route has a place, under its old address', () => {
  const gm: Record<string, string> = {
    '': 'overview', sessions: 'sessions', timeline: 'sessions', tables: 'sessions', worldmap: 'maps', battlemap: 'maps',
    notes: 'world', npcs: 'world', families: 'world', races: 'world', locations: 'world', items: 'world', map: 'world', tags: 'world',
    players: 'players', handouts: 'players', gallery: 'players', loot: 'players',
  }
  for (const [sub, key] of Object.entries(gm)) {
    expect(placeFor(GM_PLACES, sub)?.key, sub).toBe(key)
    expect(campaignPageLabel(sub), sub).not.toBeNull()
  }
  const player: Record<string, string> = {
    '': 'overview', characters: 'characters', story: 'story', handouts: 'shared', gallery: 'shared', worldmap: 'shared', loot: 'shared',
  }
  for (const [sub, key] of Object.entries(player)) expect(placeFor(PLAYER_PLACES, sub)?.key, sub).toBe(key)
  // Players have no Connections page.
  expect(placeFor(PLAYER_PLACES, 'map')).toBeUndefined()
})

test('campaigns group by role with the pinned one first', () => {
  const list = [c('a'), c('b'), c('p', { role: 'player' })]
  const groups = groupByRole(list, { dm: list[1], player: null })
  expect(groups.map((g) => [g.slot, g.campaigns.map((x) => x.id)])).toEqual([['dm', ['b', 'a']], ['player', ['p']]])
  expect(groupByRole([c('p', { role: 'player' })], undefined).map((g) => g.slot)).toEqual(['player'])
})

test('the menu shows the pinned campaigns and the one you are in, once each', () => {
  const pins = { dm: c('a'), player: c('p', { role: 'player' }) }
  expect(menuCampaigns(pins, null).map((x) => x.id)).toEqual(['a', 'p'])
  expect(menuCampaigns(pins, c('a')).map((x) => x.id)).toEqual(['a', 'p'])
  expect(menuCampaigns(pins, c('b')).map((x) => x.id)).toEqual(['a', 'p', 'b'])
  expect(menuCampaigns(undefined, undefined)).toEqual([])
})

test('Game Master tools are left out only for someone who only plays', () => {
  const player = c('p', { role: 'player' })
  expect(showGmTools([])).toBe(true)
  expect(showGmTools([player])).toBe(false)
  expect(showGmTools([player, c('a')])).toBe(true)
  expect(showGmTools([player, c('a', { archived: true })])).toBe(false)
})

test('the collapsed tile uses two letters', () => {
  expect(shortName('The Hollow Crown')).toBe('HC')
  expect(shortName('Starfall')).toBe('ST')
  expect(shortName('')).toBe('?')
})
