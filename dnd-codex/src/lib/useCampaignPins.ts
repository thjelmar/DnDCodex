import { useSyncExternalStore } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db/db'
import { toggleCampaignPin } from '../db/repo'
import type { Campaign } from '../db/types'
import { isDemo } from './demo'
import { CAMPAIGN_PINS_ID, pinSlot, resolvePins, togglePin, type PinIds, type ResolvedPins } from './campaignPins'

// The demo never writes passive preferences (like the Overview layout, T-88), so demo pins
// live here and last until the page reloads.
let demoPins: PinIds | null = null
const listeners = new Set<() => void>()
function subscribe(cb: () => void) {
  listeners.add(cb)
  return () => listeners.delete(cb)
}

/** The pinned campaigns, or undefined for the few milliseconds while the local read runs. */
export function useCampaignPins(): ResolvedPins | undefined {
  const demo = useSyncExternalStore(subscribe, () => demoPins)
  return useLiveQuery(async () => {
    const ids = isDemo() ? demo : await db.campaignPins.get(CAMPAIGN_PINS_ID)
    const wanted = [ids?.dm, ids?.player].filter((id): id is string => !!id)
    return resolvePins(ids, await db.campaigns.bulkGet(wanted))
  }, [demo])
}

/** Pins the campaign (replacing the other pin of its kind), or unpins it. */
export function toggleCampaign(campaign: Campaign): void {
  const slot = pinSlot(campaign)
  if (!isDemo()) {
    void toggleCampaignPin(slot, campaign.id)
    return
  }
  demoPins = togglePin(demoPins, slot, campaign.id)
  listeners.forEach((cb) => cb())
}
