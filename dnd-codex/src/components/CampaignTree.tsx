import { useEffect } from 'react'
import { NavLink, useLocation, useMatch } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db/db'
import { Icon } from './Icon'
import { CAMPAIGN_NAV_GROUPS, campaignGroupKey, type CampaignNavGroup } from '../lib/campaignNav'
import { useCampaignCounts, type CampaignCounts } from '../lib/useCampaignCounts'
import { useNavCollapsed } from '../lib/useNavCollapsed'
import { useCampaignPins } from '../lib/useCampaignPins'
import { pinSlot } from '../lib/campaignPins'
import { PinButton } from './PinButton'

// The active campaign's pages as a tree in the sidebar (and so in the phone
// drawer): the campaign name links to its Overview, then four collapsible groups.
// It only renders on /campaign/:id and /player/:id routes, so other screens keep
// the plain sidebar. Groups start collapsed, animate open and closed, and remember
// their state per group, except the group holding the current page, which opens by
// itself and is marked in accent. A player gets only the name row: their pages are
// the in-page tab bar. The pin on that row pins the campaign from inside it (T-233).

export function CampaignTree() {
  const dmMatch = useMatch('/campaign/:campaignId/*')
  const playerMatch = useMatch('/player/:campaignId/*')
  const campaignId = (dmMatch ?? playerMatch)?.params.campaignId
  const campaign = useLiveQuery(
    async () => (campaignId ? ((await db.campaigns.get(campaignId)) ?? null) : null),
    [campaignId],
  )
  const counts = useCampaignCounts(dmMatch ? campaignId : undefined)
  const pins = useCampaignPins()
  // The id check: just after a switch, the query still holds the last campaign.
  if (!campaign || campaign.id !== campaignId || !pins) return null
  const slot = pinSlot(campaign)
  // A pinned campaign already has its block at the top of the sidebar (PinnedCampaigns).
  if (pins[slot]?.id === campaignId) return null
  if (playerMatch && slot !== 'player') return null
  const base = `/${dmMatch ? 'campaign' : 'player'}/${campaignId}`

  return (
    <div className="ctree" aria-label={`${campaign.name} pages`}>
      <div className="ctree-pin-row">
        <NavLink to={base} end className="nav-link ctree-head">
          <span className="ico" style={{ color: campaign.color }} aria-hidden>
            ●
          </span>
          <span className="ctree-name">{campaign.name}</span>
        </NavLink>
        {/* An archived campaign can't be shown pinned (resolvePins). */}
        {!campaign.archived && <PinButton campaign={campaign} inSidebar />}
      </div>
      {dmMatch && CAMPAIGN_NAV_GROUPS.map((g) => <TreeGroup key={g.key} group={g} base={base} counts={counts} />)}
    </div>
  )
}

/** The four page groups of one campaign: the open one here, or the pinned one. */
export function CampaignGroups({ campaignId }: { campaignId: string }) {
  const counts = useCampaignCounts(campaignId)
  return CAMPAIGN_NAV_GROUPS.map((g) => (
    <TreeGroup key={g.key} group={g} base={`/campaign/${campaignId}`} counts={counts} idPrefix="pinned-" />
  ))
}

function TreeGroup({
  group,
  base,
  counts,
  idPrefix = '',
}: {
  group: CampaignNavGroup
  base: string
  counts: CampaignCounts | undefined
  /** Keeps panel ids unique: a pinned campaign and another open one can both show a tree. */
  idPrefix?: string
}) {
  // Collapsed by default (T-68), remembered per browser. The group that holds the
  // current page is the exception: it opens on first render and whenever the route
  // moves into it (a reload, a deep link, a search result or a backlink), so the
  // current link is never hidden. That open is transient, so it doesn't overwrite
  // a stored choice; closing it by hand sticks until the route changes again.
  const { pathname } = useLocation()
  const sub = pathname.startsWith(`${base}/`) ? pathname.slice(base.length + 1) : ''
  const hasActive = campaignGroupKey(sub) === group.key
  const [open, toggle, openNow] = useNavCollapsed(`ctree.${group.key}`, false, hasActive)
  useEffect(() => {
    if (hasActive) openNow()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pathname, hasActive])
  const panelId = `${idPrefix}ctree-panel-${group.key}`
  return (
    <>
      <button
        className={`sidebar-heading sidebar-heading-btn ctree-group${hasActive ? ' has-active' : ''}`}
        onClick={toggle}
        aria-expanded={open}
        aria-controls={panelId}
      >
        <span>{group.label}</span>
        <Icon
          name="chevron-right"
          size={12}
          color="currentColor"
          className={`sidebar-caret${open ? ' open' : ''}`}
        />
      </button>
      {/* Always mounted so the height can animate (grid rows 0fr to 1fr); while
          closed it's visibility:hidden, which also drops the links from the tab
          order and the accessibility tree once the close finishes. */}
      <div id={panelId} className="ctree-panel" data-open={open} role="group" aria-label={group.label}>
        <div className="ctree-panel-inner">
          {group.items.map((i) => {
            const n = i.count && counts ? counts[i.count] : undefined
            return (
              <NavLink key={i.to} to={`${base}/${i.to}`} className="nav-link ctree-link">
                <span>{i.label}</span>
                {n !== undefined && n > 0 && <span className="ctree-count">{n}</span>}
              </NavLink>
            )
          })}
        </div>
      </div>
    </>
  )
}
