import type { Campaign, SceneGrid } from '../db/types'
import { useReducedMotion } from './useReducedMotion.ts'

// Battle map motion (T-250). Two things turn it all off: the device's own reduced-motion setting,
// and the DM's "Reduce effects for everyone" switch, which travels to players inside the grid JSON.

/** A token's glide to its new square, in milliseconds. */
export const GLIDE_MS = 220
/** Newly revealed fog and a changed light picture fade over this long. */
export const FADE_MS = 300

/** True when nothing on the board should move: reduced motion here, or the DM's switch. */
export function useStill(calm?: boolean): boolean {
  return useReducedMotion() || !!calm
}

/** The grid as players get it: with the DM's "Reduce effects for everyone" stamped on it. */
export function gridForTable(grid: SceneGrid, campaign: Pick<Campaign, 'reduceEffects'>): SceneGrid {
  return campaign.reduceEffects ? { ...grid, calm: true } : grid
}
