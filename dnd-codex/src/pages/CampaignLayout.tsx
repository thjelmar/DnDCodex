import { Fragment } from 'react'
import { useParams, Outlet, useOutletContext, useLocation, Link } from 'react-router-dom'
import { SubTabs } from '../components/SubTabs'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db/db'
import { SyncToggle } from '../auth/SyncToggle'
import { PushChangesPanel } from '../components/PushChangesPanel'
import { Icon } from '../components/Icon'
import { CampaignMissing } from '../auth/CampaignMissing'
import { LiveSceneKeeper } from './LiveSceneKeeper'
import { LiveCombatKeeper } from './LiveCombatKeeper'
import { campaignCrumbs, placeFor, GM_PLACES, PEOPLE_PAGES, ROLE_CHIP, TAGS_PAGE } from '../lib/menu'
import type { Campaign } from '../db/types'

interface CampaignContext {
  campaign: Campaign
}

/** Child pages read the active campaign via useCampaign(). */
export function useCampaign(): Campaign {
  return useOutletContext<CampaignContext>().campaign
}

export function CampaignLayout() {
  const { campaignId } = useParams()
  // The battle map is a spatial tool, so it drops the text-column width cap and
  // fills the screen; the reading-width tabs keep the default .content width.
  const path = useLocation().pathname
  const wideTab = path.endsWith('/battlemap') || path.endsWith('/worldmap')
  // The battle map studio fills the screen under the subtabs, without the page padding.
  const campaign = useLiveQuery(
    // `?? null` so a missing campaign reads as "not found", not "still loading".
    async () => (campaignId ? ((await db.campaigns.get(campaignId)) ?? null) : null),
    [campaignId],
  )
  if (campaign === undefined) {
    return <div className="content faint">Loading…</div>
  }
  if (campaign === null || !campaign) {
    // Signed out, this asks the DM to sign in instead (T-178).
    return <CampaignMissing />
  }

  const base = `/campaign/${campaign.id}`
  const sub = path.startsWith(base) ? path.slice(base.length).replace(/^\/+/, '') : ''
  const crumbs = campaignCrumbs(sub)
  const place = placeFor(GM_PLACES, sub)

  return (
    <div className={`content${wideTab ? ' content-wide' : ''}${sub === '' ? ' content-overview' : ''}`}>
      <div className="camp-head">
        {/* Breadcrumb: where you are. The side menu picks the place, the subtabs the
            page; the Overview shows the big title. */}
        <nav className="camp-crumb" aria-label="Breadcrumb">
          <span aria-hidden className="camp-dot" style={{ background: campaign.color }} />
          <Link to={base} className="camp-crumb-link camp-crumb-name">
            {campaign.name}
          </Link>
          <span className="role-chip role-dm">{ROLE_CHIP.dm}</span>
          {crumbs.map((name, i) => (
            <Fragment key={name}>
              <span className="camp-crumb-sep" aria-hidden>/</span>
              <span
                className={i === crumbs.length - 1 ? 'camp-crumb-page' : 'camp-crumb-place'}
                aria-current={i === crumbs.length - 1 ? 'page' : undefined}
              >
                {name}
              </span>
            </Fragment>
          ))}
        </nav>
        <div className="camp-actions">
          <Link to={`/run/${campaign.id}`} className="btn primary small" title="At-the-table screen: session notes, what's in play, combat and dice">
            <Icon name="play" size={12} color="inherit" /> Run session
          </Link>
          <PushChangesPanel campaignId={campaign.id} />
          <SyncToggle campaign={{ id: campaign.id, name: campaign.name }} />
        </div>
      </div>

      {place && place.tabs.length > 1 && (
        <SubTabs
          base={base}
          tabs={place.tabs}
          label={`${place.label} pages`}
          extra={place.key === 'world' ? { ...TAGS_PAGE, label: 'Manage tags' } : undefined}
        />
      )}
      {PEOPLE_PAGES.some((t) => t.to === sub) && <SubTabs base={base} tabs={PEOPLE_PAGES} label="People pages" pills />}

      <Outlet context={{ campaign } satisfies CampaignContext} />
      {/* Keeps a live battle map in sync when its editor isn't open. */}
      <LiveSceneKeeper campaign={campaign} />
      {/* Mirrors the combat to players during a live session; sets the DM-only NPC warning. */}
      <LiveCombatKeeper campaign={campaign} />
    </div>
  )
}
