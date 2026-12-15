import { test, expect } from '@playwright/test'
import { doorLinkPatch, doorTokenDefaults, leaveOrigin } from '../src/lib/doorToken'
import { shouldFollowDoor, transitionFor, transitionFromRow, transitionToColumns, type DoorArrival, type LiveTransition } from '../src/lib/liveDoor'
import { playerVisibleTokens } from '../src/lib/tabletop'
import type { SceneToken } from '../src/db/types'

// Pushing the DM's open map to players (T-219). Pure logic, no browser and no backend:
// the live tests need a local Supabase stack with migration 0056 applied.

const door = (extra: Partial<SceneToken> = {}): SceneToken => ({
  id: 'd1', color: '#fff', col: 4, row: 7, size: 1, ...doorTokenDefaults(), ...doorLinkPatch('town', 'tavern'), ...extra,
})
const arrival = (extra: Partial<DoorArrival> = {}): DoorArrival => ({
  id: 'a1', kind: 'enter', fromSceneId: 'town', toSceneId: 'tavern', origin: { col: 4, row: 7 }, ...extra,
})
// The columns the scene row gets, as the app writes them (sceneToRow adds the map fields).
const columns = (t: LiveTransition | null) => ({ scene_id: 'tavern', ...transitionToColumns(t) })
const sceneFromRow = (r: Record<string, unknown>) => ({ sceneId: r.scene_id, transition: transitionFromRow(r) })

test.describe('push the open map', () => {
  test('follows a door only when the map the DM left was on show', () => {
    expect(shouldFollowDoor(arrival(), 'town', 'tavern')).toBe(true)
    expect(shouldFollowDoor(arrival(), null, 'tavern')).toBe(false) // nothing on show
    expect(shouldFollowDoor(arrival(), 'inn', 'tavern')).toBe(false) // another map on show
    expect(shouldFollowDoor(arrival(), 'town', 'cellar')).toBe(false) // not the map that was opened
    expect(shouldFollowDoor(null, 'town', 'tavern')).toBe(false)
  })

  test('leaving follows too, with the door the party left by', () => {
    expect(shouldFollowDoor(arrival({ kind: 'leave', fromSceneId: 'tavern', toSceneId: 'town' }), 'tavern', 'town')).toBe(true)
    expect(leaveOrigin([door()], 'tavern')).toEqual({ col: 4, row: 7 })
    expect(leaveOrigin([door()], 'cellar')).toBeNull()
    expect(leaveOrigin([], 'tavern')).toBeNull()
  })

  test('the row records the move and a player reads it back', () => {
    const at = new Date('2026-12-15T20:00:00Z')
    const t = transitionFor(arrival(), at)
    expect(t).toEqual({ kind: 'enter', col: 4, row: 7, at: at.toISOString() })
    const row = columns(t)
    expect(row).toMatchObject({ scene_id: 'tavern', transition: 'enter', transition_col: 4, transition_row: 7, transition_at: at.toISOString() })
    expect(sceneFromRow(row).transition).toEqual(t)
  })

  test('a door with no cell starts the zoom from the middle (null cell)', () => {
    expect(transitionFor(arrival({ origin: null })).col).toBeNull()
  })

  test('late joiner and reload: the row alone says which map is open', () => {
    const joined = sceneFromRow(columns(transitionFor(arrival())))
    expect(joined.sceneId).toBe('tavern')
    expect(joined.transition?.at).toBeTruthy() // lets the player side tell old from new (T-220)
  })

  test('a plain show carries no transition, and an old row reads as none', () => {
    const row = columns(null)
    expect(row).toMatchObject({ transition: null, transition_col: null, transition_row: null, transition_at: null })
    expect(sceneFromRow(row).transition).toBeNull()
    const { transition: _t, transition_col: _c, transition_row: _r, transition_at: _a, ...before0056 } = row
    expect(sceneFromRow(before0056).transition).toBeNull()
  })

  test('the row never carries a door link or a hidden door', () => {
    const row = columns(transitionFor(arrival()))
    const text = JSON.stringify(row)
    expect(text).not.toContain('doorSceneId')
    expect(Object.keys(row).some((k) => /door/i.test(k))).toBe(false)
  })

  test('hidden doors are withheld from players, even on the map the DM pushed', () => {
    expect(playerVisibleTokens([door()], null)).toHaveLength(0)
    expect(playerVisibleTokens([door({ hidden: false, col: 1 }), door({ id: 'd2' })], null).map((t) => t.id)).toEqual(['d1'])
  })
})
