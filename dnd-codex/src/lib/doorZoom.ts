import type { Id } from '../db/types'
import type { LiveTransition } from './liveDoor'

/**
 * When a player's screen plays the door zoom (T-220). The DM's move lands on the live
 * scene row as a transition with a timestamp. A player plays it once: for a new
 * timestamp, on a map change they were watching.
 */
export interface ZoomTrack {
  /** The map the player's board last showed, or null before the first one. */
  sceneId: Id | null
  /** The newest transition timestamp the player has already handled. */
  seenAt: string | null
}

export const START_TRACK: ZoomTrack = { sceneId: null, seenAt: null }

/** A move older than this was not made while the player was watching (a reconnect, a tab that slept). */
export const FRESH_MS = 30_000

export interface ZoomPlan {
  track: ZoomTrack
  /** The zoom to play, or null to just show the map. */
  play: LiveTransition | null
}

/**
 * Decides what the player's board does when the live scene row changes.
 * - First map after joining or reloading: show it, play nothing, remember its timestamp.
 * - Same map: show it (the DM changed fog or tokens), play nothing.
 * - A different map with a timestamp not seen before, and recent: play it once.
 * - Reduced motion, a seen timestamp or a stale one: swap without a zoom.
 */
export function planZoom(
  track: ZoomTrack,
  scene: { sceneId: Id; transition: LiveTransition | null } | null,
  opts: { reducedMotion: boolean; now?: number },
): ZoomPlan {
  if (!scene) return { track: { sceneId: null, seenAt: track.seenAt }, play: null }
  const t = scene.transition
  const next: ZoomTrack = { sceneId: scene.sceneId, seenAt: t?.at || track.seenAt }
  if (track.sceneId == null || track.sceneId === scene.sceneId) return { track: next, play: null }
  if (!t || !t.at || t.at === track.seenAt || opts.reducedMotion) return { track: next, play: null }
  const age = (opts.now ?? Date.now()) - Date.parse(t.at)
  if (!Number.isFinite(age) || age > FRESH_MS) return { track: next, play: null }
  return { track: next, play: t }
}

/** Where the zoom starts inside the board, in pixels of its box: the door's cell, or the middle. */
export function zoomOrigin(
  box: { width: number; height: number },
  map: { width: number; height: number; grid: { cellPx: number; offsetX: number; offsetY: number } },
  t: Pick<LiveTransition, 'col' | 'row'>,
): { x: number; y: number } {
  if (t.col == null || t.row == null || !map.width || !map.height) return { x: box.width / 2, y: box.height / 2 }
  const px = map.grid.offsetX + (t.col + 0.5) * map.grid.cellPx
  const py = map.grid.offsetY + (t.row + 0.5) * map.grid.cellPx
  const clamp = (v: number) => Math.min(1, Math.max(0, v))
  return { x: clamp(px / map.width) * box.width, y: clamp(py / map.height) * box.height }
}

/** The new map is ready to show once its picture and its tokens have both arrived (or the wait ran out). */
export function newMapReady(held: { mapUrl: string | null; tokens: unknown }, now: { mapUrl: string | null; tokens: unknown }, waitedMs: number, maxMs = 1500): boolean {
  if (waitedMs >= maxMs) return true
  return now.tokens !== held.tokens && now.mapUrl !== held.mapUrl
}

/**
 * The element a door zoom animates (T-225): the map board only. The page around it, the
 * editor panels and the token card (a sibling of the board) stay still.
 */
export function doorBoard(box: HTMLElement | null): HTMLElement | null {
  return box?.querySelector<HTMLElement>('.tabletop-view') ?? null
}

/** Clip the board to its own frame while it zooms, so it can't spill over its neighbours. Returns the undo. */
export function clipBoard(board: HTMLElement | null): () => void {
  const frame = board?.parentElement
  frame?.classList.add('door-clip')
  return () => frame?.classList.remove('door-clip')
}
