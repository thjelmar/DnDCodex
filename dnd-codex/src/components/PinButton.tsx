import { Icon } from './Icon'
import type { Campaign } from '../db/types'
import { pinSlot } from '../lib/campaignPins'
import { toggleCampaign, useCampaignPins } from '../lib/useCampaignPins'

/** Pin or unpin a campaign, on a campaign card (T-230). */
export function PinButton({ campaign }: { campaign: Campaign }) {
  const pins = useCampaignPins()
  const slot = pinSlot(campaign)
  const pinned = pins?.[slot]?.id === campaign.id
  const kind = slot === 'dm' ? 'DM' : 'player'
  const label = pinned ? `Unpin ${campaign.name}` : `Pin ${campaign.name}`
  return (
    <button
      type="button"
      className={`pin-btn${pinned ? ' pinned' : ''}`}
      aria-label={label}
      title={pinned ? 'Unpin from the sidebar' : `Pin to the sidebar (one ${kind} campaign at a time)`}
      // The card around it opens the campaign.
      onClick={(e) => {
        e.stopPropagation()
        toggleCampaign(campaign)
      }}
    >
      <Icon name="pin" size={16} color="currentColor" />
    </button>
  )
}
