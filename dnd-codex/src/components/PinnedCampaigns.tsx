import { useEffect } from 'react'
import { NavLink, useLocation } from 'react-router-dom'
import { Icon } from './Icon'
import { CampaignGroups } from './CampaignTree'
import type { Campaign } from '../db/types'
import { pinSlot } from '../lib/campaignPins'
import { toggleCampaign, useCampaignPins } from '../lib/useCampaignPins'
import { useNavCollapsed } from '../lib/useNavCollapsed'

// Pinned campaigns at the top of the sidebar, and so of the phone drawer (T-230): at most one
// DM campaign and one player campaign, each in the same style as the open campaign's tree.

export function PinnedCampaigns() {
  const pins = useCampaignPins()
  return (
    <>
      {pins?.dm && <PinnedCampaign key={pins.dm.id} campaign={pins.dm} />}
      {pins?.player && <PinnedCampaign key={pins.player.id} campaign={pins.player} />}
    </>
  )
}

function PinnedCampaign({ campaign }: { campaign: Campaign }) {
  const slot = pinSlot(campaign)
  const base = `/${slot === 'dm' ? 'campaign' : 'player'}/${campaign.id}`
  const { pathname } = useLocation()
  const inside = pathname === base || pathname.startsWith(`${base}/`)
  // Open until the user closes it (remembered per kind), and opened again whenever the route
  // moves into the campaign, so the current page is never hidden.
  const [open, toggle, openNow] = useNavCollapsed(`pin.${slot}`, true, inside)
  useEffect(() => {
    if (inside) openNow()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pathname, inside])
  const panelId = `pinned-panel-${slot}`

  return (
    <div className="ctree ctree-pinned" aria-label={`${campaign.name} (pinned)`} data-testid={`pinned-${slot}`}>
      <div className="sidebar-heading ctree-pin-label">
        <span>Pinned · {slot === 'dm' ? 'DM' : 'Player'}</span>
        <button
          type="button"
          className="ctree-pin-btn"
          onClick={() => toggleCampaign(campaign)}
          aria-label={`Unpin ${campaign.name}`}
          title="Unpin"
        >
          <Icon name="x" size={12} color="currentColor" />
        </button>
      </div>
      <div className="ctree-pin-row">
        <NavLink to={base} end className="nav-link ctree-head">
          <span className="ico" style={{ color: campaign.color }} aria-hidden>
            ●
          </span>
          <span className="ctree-name">{campaign.name}</span>
        </NavLink>
        <button
          type="button"
          className="ctree-pin-btn"
          onClick={toggle}
          aria-expanded={open}
          aria-controls={panelId}
          aria-label={`${open ? 'Hide' : 'Show'} ${campaign.name} pages`}
        >
          <Icon name="chevron-right" size={13} color="currentColor" className={`sidebar-caret${open ? ' open' : ''}`} />
        </button>
      </div>
      <div id={panelId} hidden={!open}>
        {slot === 'dm' ? <CampaignGroups campaignId={campaign.id} /> : <PlayerPages campaign={campaign} base={base} />}
      </div>
    </div>
  )
}

/** The same destinations as the player's tab bar (PlayerNav). The DM-shared pages need a
 *  campaign that is linked to the DM's. */
function PlayerPages({ campaign, base }: { campaign: Campaign; base: string }) {
  const link = (to: string, label: string) => (
    <NavLink to={`${base}/${to}`} className="nav-link ctree-link">
      <span>{label}</span>
    </NavLink>
  )
  return (
    <>
      {link('characters', 'Characters')}
      {link('story', 'Story so far')}
      {campaign.linkedCampaignId && (
        <>
          <div className="sidebar-heading ctree-group">Shared</div>
          {link('handouts', 'Handouts')}
          {link('gallery', 'Gallery')}
          {link('worldmap', 'World map')}
          {link('loot', 'Party loot')}
        </>
      )}
    </>
  )
}
