import { test, expect } from '@playwright/test'
import { FRESH_MS, START_TRACK, newMapReady, planZoom, zoomOrigin, type ZoomTrack } from '../src/lib/doorZoom'
import type { LiveTransition } from '../src/lib/liveDoor'

// Players see the door zoom (T-220). Pure logic, no browser and no backend: it decides
// when a player's board plays the zoom. The live check needs a local Supabase stack
// with migration 0056, and the zoom itself needs a look on a phone.

const NOW = Date.parse('2026-12-15T20:00:10Z')
const at = (s: number) => new Date(NOW - s * 1000).toISOString()
const move = (extra: Partial<LiveTransition> = {}): LiveTransition => ({ kind: 'enter', col: 4, row: 7, at: at(2), ...extra })
const scene = (sceneId: string, transition: LiveTransition | null) => ({ sceneId, transition })
const watching = (sceneId: string, seenAt: string | null = null): ZoomTrack => ({ sceneId, seenAt })
const opts = { reducedMotion: false, now: NOW }

test.describe('players see the door zoom', () => {
  test('a new move plays once, then not again for the same timestamp', () => {
    const t = move()
    const first = planZoom(watching('town'), scene('tavern', t), opts)
    expect(first.play).toEqual(t)
    expect(first.track).toEqual({ sceneId: 'tavern', seenAt: t.at })
    // The same row arrives again (another field changed, a refresh): no replay.
    expect(planZoom(first.track, scene('tavern', t), opts).play).toBeNull()
    // Even if the player is somehow back on the town, the seen timestamp does not play twice.
    expect(planZoom(watching('town', t.at), scene('tavern', t), opts).play).toBeNull()
  })

  test('leaving plays the leave move; a newer timestamp plays again', () => {
    const enter = move()
    const leave = move({ kind: 'leave', at: at(1) })
    const p = planZoom(watching('tavern', enter.at), scene('town', leave), opts)
    expect(p.play?.kind).toBe('leave')
  })

  test('a late joiner or reload shows the map and plays nothing', () => {
    const t = move()
    const p = planZoom(START_TRACK, scene('tavern', t), opts)
    expect(p.play).toBeNull()
    expect(p.track).toEqual({ sceneId: 'tavern', seenAt: t.at })
    // The first row after joining is remembered, so the next update of it stays quiet too.
    expect(planZoom(p.track, scene('tavern', t), opts).play).toBeNull()
  })

  test('an old move found on a reconnect does not play', () => {
    const old = move({ at: at(FRESH_MS / 1000 + 5) })
    expect(planZoom(watching('town'), scene('tavern', old), opts).play).toBeNull()
  })

  test('reduced motion swaps instantly, and still remembers the move', () => {
    const t = move()
    const p = planZoom(watching('town'), scene('tavern', t), { ...opts, reducedMotion: true })
    expect(p.play).toBeNull()
    expect(p.track).toEqual({ sceneId: 'tavern', seenAt: t.at })
  })

  test('a plain show of another map, or no map, lands on the right map without a zoom', () => {
    expect(planZoom(watching('town'), scene('inn', null), opts)).toEqual({ track: { sceneId: 'inn', seenAt: null }, play: null })
    expect(planZoom(watching('town', 'x'), null, opts)).toEqual({ track: { sceneId: null, seenAt: 'x' }, play: null })
    // The same map updating (fog, tokens) never zooms.
    expect(planZoom(watching('town'), scene('town', move()), opts).play).toBeNull()
  })

  test('the zoom starts at the door cell, or the middle without one', () => {
    const map = { width: 1000, height: 500, grid: { cellPx: 50, offsetX: 0, offsetY: 0 } }
    const box = { width: 500, height: 250 }
    expect(zoomOrigin(box, map, { col: 4, row: 7 })).toEqual({ x: 112.5, y: 187.5 })
    expect(zoomOrigin(box, map, { col: null, row: null })).toEqual({ x: 250, y: 125 })
    expect(zoomOrigin(box, map, { col: 999, row: 999 })).toEqual({ x: 500, y: 250 }) // clamped inside the board
  })

  test('the old tokens stay up until the new map and its tokens have arrived', () => {
    const oldTokens = [{ id: 'party' }]
    const held = { mapUrl: 'blob:town', tokens: oldTokens }
    // The scene row changed but the tokens (and the picture) have not: keep holding.
    expect(newMapReady(held, { mapUrl: 'blob:town', tokens: oldTokens }, 800)).toBe(false)
    expect(newMapReady(held, { mapUrl: 'blob:tavern', tokens: oldTokens }, 800)).toBe(false)
    expect(newMapReady(held, { mapUrl: 'blob:town', tokens: [] }, 800)).toBe(false)
    // Both arrived: swap.
    expect(newMapReady(held, { mapUrl: 'blob:tavern', tokens: [] }, 800)).toBe(true)
    // A map that never finishes loading does not freeze the board forever.
    expect(newMapReady(held, { mapUrl: 'blob:town', tokens: oldTokens }, 1600)).toBe(true)
  })
})
