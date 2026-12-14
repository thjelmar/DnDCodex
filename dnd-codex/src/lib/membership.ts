import { db } from '../db/db'
import { updateCampaign } from '../db/repo'
import { getMyCampaignIds } from '../auth/cloud'

/**
 * Brings the player campaigns on this device in line with the account's
 * memberships. When the DM removes a player, their local campaign is archived and
 * unlinked, so no page asks the cloud for content it can no longer read. Nothing
 * is deleted: their notes and characters stay, and rejoining links it again.
 */
export async function reconcileMemberships(userId: string): Promise<void> {
  // Read the local campaigns first: one joined while the query below is in
  // flight must not be judged by an answer that predates it.
  const local = await db.campaigns
    .filter((c) => c.role === 'player' && !!(c.linkedCampaignId || c.removedFromCampaignId))
    .toArray()
  if (local.length === 0) return
  const mine = await getMyCampaignIds(userId)
  if (!mine) return
  for (const c of local) {
    if (c.linkedCampaignId && !mine.has(c.linkedCampaignId)) {
      await updateCampaign(c.id, { archived: true, linkedCampaignId: null, removedFromCampaignId: c.linkedCampaignId })
    } else if (c.removedFromCampaignId && mine.has(c.removedFromCampaignId)) {
      await updateCampaign(c.id, { archived: false, linkedCampaignId: c.removedFromCampaignId, removedFromCampaignId: null })
    }
  }
}
