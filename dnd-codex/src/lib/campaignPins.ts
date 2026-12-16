// Pinned campaigns (T-230): at most one DM campaign and one player campaign at the top of the
// sidebar. These are the pure rules; the record lives in Dexie (db.campaignPins) and syncs per
// account through user_records.
import type { Campaign, CampaignPinsRecord } from '../db/types'

/** The one pins record's key, in Dexie and in the cloud (`user_records.id` is a uuid). */
export const CAMPAIGN_PINS_ID = '0b6f2f5e-7a1c-4c3e-9d52-6f1a8e4c0002'

export type PinSlot = 'dm' | 'player'
export type PinIds = Pick<CampaignPinsRecord, PinSlot>

/** Campaigns without a role predate players, so they are the DM's. */
export function pinSlot(c: Pick<Campaign, 'role'>): PinSlot {
  return c.role === 'player' ? 'player' : 'dm'
}

/** The ids after pinning `campaignId` in `slot`; pinning the pinned one again unpins it. */
export function togglePin(current: PinIds | null | undefined, slot: PinSlot, campaignId: string): PinIds {
  const next: PinIds = { dm: current?.dm ?? null, player: current?.player ?? null }
  next[slot] = next[slot] === campaignId ? null : campaignId
  return next
}

export type ResolvedPins = { dm: Campaign | null; player: Campaign | null }

/** The pinned campaigns that can be shown: an archived, deleted or not-yet-synced one, or one
 *  whose role no longer matches its slot, is left out. Never writes, so a pin comes back when
 *  the campaign does. */
export function resolvePins(ids: PinIds | null | undefined, campaigns: readonly (Campaign | undefined)[]): ResolvedPins {
  const find = (slot: PinSlot) =>
    campaigns.find((c): c is Campaign => !!c && c.id === ids?.[slot] && !c.archived && pinSlot(c) === slot) ?? null
  return { dm: find('dm'), player: find('player') }
}
