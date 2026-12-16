import { Icon } from './Icon'
import type { Campaign } from '../db/types'
import { pinSlot } from '../lib/campaignPins'
import { toggleCampaign, useCampaignPins } from '../lib/useCampaignPins'

/** Pin or unpin a campaign: on a campaign card (T-230), or on its own row in the sidebar,
 *  where a pinned one wears the DM or player badge color from Home (T-233). */
export function PinButton({ campaign, inSidebar = false }: { campaign: Campaign; inSidebar?: boolean }) {
  const pins = useCampaignPins()
  const slot = pinSlot(campaign)
  const pinned = pins?.[slot]?.id === campaign.id
  const kind = slot === 'dm' ? 'DM' : 'player'
  let label = pinned ? `Unpin ${campaign.name}` : `Pin ${campaign.name}`
  let title = pinned ? 'Unpin from the sidebar' : `Pin to the sidebar (one ${kind} campaign at a time)`
  if (inSidebar) {
    label += pinned ? ` (pinned ${kind} campaign)` : ` as your ${kind} campaign`
    if (pinned) title = `Pinned as your ${kind} campaign. Click to unpin.`
  }
  return (
    <button
      type="button"
      className={`${inSidebar ? `ctree-pin-btn pin-${slot}` : 'pin-btn'}${pinned ? ' pinned' : ''}`}
      aria-label={label}
      title={title}
      // The card around it opens the campaign.
      onClick={(e) => {
        e.stopPropagation()
        toggleCampaign(campaign)
      }}
    >
      <Icon name="pin" size={inSidebar ? 14 : 16} color="currentColor" />
    </button>
  )
}
