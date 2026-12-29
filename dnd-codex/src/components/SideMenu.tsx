import { useEffect, useState, type CSSProperties, type ReactNode } from 'react'
import { Link, NavLink, useLocation, useMatch } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db/db'
import { AccountArea } from '../auth/AccountArea'
import { useAuth } from '../auth/AuthProvider'
import type { Campaign } from '../db/types'
import { APP_NAME } from '../lib/appName'
import { pinSlot } from '../lib/campaignPins'
import { isDemo } from '../lib/demo'
import {
  GM_PLACES,
  PLAYER_PLACES,
  ROLE_CHIP,
  ROLE_TEXT,
  campaignBase,
  menuCampaigns,
  placeFor,
  shortName,
  showGmTools,
} from '../lib/menu'
import { useCampaignPins } from '../lib/useCampaignPins'
import { useChangelogUnseen } from '../lib/useChangelog'
import { useIsAdmin } from '../lib/useIsAdmin'
import { Icon, type IconName } from './Icon'
import { LogoMark } from './LogoMark'
import { NotificationBell } from './NotificationBell'
import { PinButton } from './PinButton'

// The one side menu (T-269), on a computer and in the phone drawer. From the top: the logo
// (which goes home), Search, a row of app buttons, the campaigns, then the tools that
// belong to no campaign. Collapsed (computer only) it is a narrow strip of icons.

const isMac = typeof navigator !== 'undefined' && /Mac|iPod|iPhone|iPad/.test(navigator.platform)

interface SideMenuProps {
  /** The icon strip. Never set on a phone, where the menu is a drawer. */
  strip: boolean
  onToggleCollapse: () => void
  onOpenSearch: () => void
  onOpenDice: () => void
  onOpenPrefs: () => void
  onOpenBug: () => void
  onSwitchCampaign: () => void
  /** A tap on any link closes the drawer, even a link to the page you're on. */
  onNavigate: () => void
}

/** The campaign in the address bar, the route after it, and which side you're on. */
function useCurrentCampaign() {
  const gm = useMatch('/campaign/:campaignId/*')
  const player = useMatch('/player/:campaignId/*')
  const match = gm ?? player
  const id = match?.params.campaignId
  const campaign = useLiveQuery(async () => (id ? ((await db.campaigns.get(id)) ?? null) : null), [id])
  // Just after a switch, the query still holds the last campaign.
  const current = campaign && campaign.id === id ? campaign : null
  return { current, sub: match?.params['*'] ?? '' }
}

export function SideMenu(props: SideMenuProps) {
  const { strip, onToggleCollapse, onOpenSearch, onOpenDice, onSwitchCampaign, onNavigate } = props
  const { current, sub } = useCurrentCampaign()
  const campaigns = useLiveQuery(() => db.campaigns.toArray(), [])
  const gmTools = !!campaigns && showGmTools(campaigns)
  // Archived campaigns are ignored here: with only those, there is nothing to switch to. Home
  // still lists them, and one you open from there still shows its own pages (T-276).
  const canSwitch = !!campaigns && campaigns.some((c) => !c.archived)
  const { pathname } = useLocation()

  return (
    <nav
      className={`sidebar${strip ? ' strip' : ''}`}
      aria-label="Menu"
      onClick={(e) => {
        if ((e.target as HTMLElement).closest('a')) onNavigate()
      }}
    >
      {strip ? (
        <>
          <Link to="/" className="strip-home" title="Home" aria-label={`${APP_NAME}, go to Home`}>
            <LogoMark size={28} />
          </Link>
          <div className="strip-top">
            <button className="nav-link" onClick={onToggleCollapse} aria-label="Open the menu" title="Open the menu">
              <span className="ico"><Icon name="chevron-right" /></span>
            </button>
            <button className="nav-link" onClick={onOpenSearch} title="Search" aria-label="Search">
              <span className="ico"><Icon name="search" /></span>
            </button>
          </div>
        </>
      ) : (
        <>
          <div className="brand">
            <Link to="/" className="brand-home" title="Home" aria-label={`${APP_NAME}, go to Home`}>
              <span className="glyph"><LogoMark size={27} /></span>
              <span>{APP_NAME}</span>
            </Link>
            <button className="sidebar-collapse-btn" onClick={onToggleCollapse} aria-label="Collapse menu" title="Collapse menu">
              <Icon name="chevron-left" size={16} color="currentColor" />
            </button>
          </div>
          {/* Search: a pill with a darker fill; the shortcut hint shows on hover. */}
          <button className="sidebar-search" onClick={onOpenSearch} aria-label="Search">
            <span className="ico"><Icon name="search" /></span>
            <span>Search</span>
            <span className="sidebar-search-kbd" aria-hidden>
              <kbd>{isMac ? '⌘' : 'Ctrl'}</kbd>
              <kbd>K</kbd>
            </span>
          </button>
        </>
      )}

      <AppButtons {...props} />

      {/* With no campaigns at all there is nothing to switch to, so this part stays out of the menu
          (My characters stays: you can keep characters that belong to no campaign). */}
      {(canSwitch || current) &&
        (strip ? (
          <StripCampaign current={current} sub={sub} onSwitch={onSwitchCampaign} canSwitch={canSwitch} />
        ) : (
          <CampaignBlocks current={current} sub={sub} onSwitch={onSwitchCampaign} canSwitch={canSwitch} />
        ))}

      {/* The tools that belong to no campaign. */}
      <div className={`menu-tools${gmTools ? '' : ' no-gm'}`}>
        <Tool to="/characters" icon="user" label="My characters" short="Characters" strip={strip} testid="nav-characters" />
        {gmTools && (
          <Tool to="/tools/generators" icon="tools" label="Tools" strip={strip} on={pathname.startsWith('/tools/')} />
        )}
        {/* Daily Duel: public + local-only, so it's hidden in the demo. */}
        {!isDemo() && <Tool to="/daily" icon="swords" label="Daily Duel" short="Duel" strip={strip} />}
        <button className="nav-link" onClick={onOpenDice} aria-label="Dice roller" title="Dice roller">
          <span className="ico"><Icon name="dice" /></span>
          <span>{strip ? 'Dice' : 'Dice roller'}</span>
        </button>
      </div>

      {!strip && (
        <>
          <div className="sidebar-spacer" />
          <div className="menu-foot">
            <NavLink to="/backup" className="nav-link menu-backup">
              <span className="ico"><Icon name="save" size={16} /></span>
              <span>Back up</span>
            </NavLink>
            <AccountArea />
          </div>
        </>
      )}
    </nav>
  )
}

function Tool({
  to,
  icon,
  label,
  short,
  strip,
  on,
  testid,
}: {
  to: string
  icon: IconName
  label: string
  short?: string
  strip: boolean
  on?: boolean
  testid?: string
}) {
  return (
    <NavLink
      to={to}
      className={({ isActive }) => `nav-link${on || isActive ? ' active' : ''}`}
      aria-label={label}
      title={label}
      data-testid={testid}
    >
      <span className="ico"><Icon name={icon} /></span>
      <span>{strip ? (short ?? label) : label}</span>
    </NavLink>
  )
}

/** Notifications, Preferences, What's New, Roadmap, Tickets (owner only), Report. */
function AppButtons({ strip, onOpenPrefs, onOpenBug }: SideMenuProps) {
  const { session } = useAuth()
  const changelogUnseen = useChangelogUnseen()
  // Only the maintainer sees the Tickets queue link (the queue itself is
  // server-protected; this just hides the nav entry). The server decides: see
  // useIsAdmin. No owner email is baked into the bundle.
  const isOwner = useIsAdmin(session?.access_token)
  // The strip is too narrow for the drawn tooltips, so it uses the browser's own.
  const tip = (text: string) => (strip ? { title: text } : { 'data-tip': text })
  const cls = ({ isActive }: { isActive: boolean }) => `icon-btn${isActive ? ' active' : ''}`
  return (
    <div className="sidebar-icons" role="group" aria-label="App">
      <NotificationBell strip={strip} />
      <button className="icon-btn" onClick={onOpenPrefs} {...tip('Preferences')} aria-label="Preferences">
        <Icon name="settings" />
        <span className="icon-btn-lbl">Preferences</span>
      </button>
      <NavLink to="/changelog" className={cls} {...tip('What’s New')} aria-label="What’s New">
        <Icon name="sparkles" />
        <span className="icon-btn-lbl">What’s New</span>
        {changelogUnseen && <span className="nav-dot" aria-label="new updates" />}
      </NavLink>
      <NavLink to="/roadmap" className={cls} {...tip('Roadmap')} aria-label="Roadmap">
        <Icon name="signpost" />
        <span className="icon-btn-lbl">Roadmap</span>
      </NavLink>
      {isOwner && (
        <NavLink to="/tickets" className={cls} {...tip('Tickets')} aria-label="Tickets">
          <Icon name="inbox" />
          <span className="icon-btn-lbl">Tickets</span>
        </NavLink>
      )}
      <button className="icon-btn" onClick={onOpenBug} {...tip('Report something')} aria-label="Report something">
        <Icon name="bug" />
        <span className="icon-btn-lbl">Report</span>
      </button>
    </div>
  )
}

interface CampaignProps {
  current: Campaign | null
  sub: string
  onSwitch: () => void
  /** False when every campaign is archived: there is no list to switch through. */
  canSwitch: boolean
}

/** The pages of one campaign: the Game Master's places, or the player's. */
function CampaignPages({ campaign, sub, here }: { campaign: Campaign; sub: string; here: boolean }) {
  const gm = pinSlot(campaign) === 'dm'
  const places = gm ? GM_PLACES : PLAYER_PLACES
  const base = campaignBase(campaign)
  const active = here ? placeFor(places, sub)?.key : undefined
  const sessions = useLiveQuery(
    () => (gm ? db.sessions.where('campaignId').equals(campaign.id).count() : 0),
    [campaign.id, gm],
  )
  return places.map((p) => {
    const to = p.tabs[0].to
    return (
      <Link
        key={p.key}
        to={to ? `${base}/${to}` : base}
        className={`nav-link camp-page${active === p.key ? ' active' : ''}`}
        aria-current={active === p.key ? 'page' : undefined}
        title={p.label}
      >
        <span className="ico"><Icon name={p.icon} size={16} /></span>
        <span>{p.label}</span>
        {p.key === 'sessions' && !!sessions && <span className="camp-count" aria-hidden>{sessions}</span>}
      </Link>
    )
  })
}

/** Pinned campaigns, then the one you're in. Only one has its pages open at a time: the one
 *  you're in, or a pinned one you opened with its arrow. */
function CampaignBlocks({ current, sub, onSwitch, canSwitch }: CampaignProps) {
  const pins = useCampaignPins()
  const [peek, setPeek] = useState<string | null>(null)
  const { pathname } = useLocation()
  useEffect(() => setPeek(null), [pathname])
  const openId = peek ?? current?.id

  return (
    <div className="camp-menu">
      {menuCampaigns(pins, current).map((c) => {
        const slot = pinSlot(c)
        const here = c.id === current?.id
        const open = openId === c.id
        const pinned = pins?.[slot]?.id === c.id
        return (
          <div
            key={c.id}
            className={`camp-block${here ? ' here' : ''}`}
            style={{ '--camp': c.color } as CSSProperties}
            data-testid={pinned ? `pinned-${slot}` : 'current-campaign'}
          >
            <div className="camp-row">
              {here && open ? (
                <span className="camp-fold" aria-hidden><span className="camp-dot" style={{ background: c.color }} /></span>
              ) : (
                <button
                  type="button"
                  className="camp-fold"
                  onClick={() => setPeek(open ? null : c.id)}
                  aria-expanded={open}
                  aria-label={`${open ? 'Hide' : 'Show'} ${c.name} pages`}
                >
                  <Icon name="chevron-right" size={14} color="currentColor" className={`sidebar-caret${open ? ' open' : ''}`} />
                </button>
              )}
              <Link to={campaignBase(c)} className="camp-name" title={c.name}>
                <span className="camp-title">{c.name}</span>
                <small>{ROLE_TEXT[slot]}</small>
              </Link>
              {/* An archived campaign can't be shown pinned (resolvePins). */}
              {!c.archived && <PinButton campaign={c} inSidebar />}
            </div>
            {open && <CampaignPages campaign={c} sub={sub} here={here} />}
          </div>
        )
      })}
      {canSwitch && <SwitchButton onClick={onSwitch}>Switch campaign</SwitchButton>}
    </div>
  )
}

/** The strip's version: one tile for the campaign you're in (it opens the switcher), then
 *  that campaign's pages. */
function StripCampaign({ current, sub, onSwitch, canSwitch }: CampaignProps) {
  const label = current ? `${current.name}: ${ROLE_TEXT[pinSlot(current)]}. Switch campaign` : 'Switch campaign'
  return (
    <div className="camp-menu">
      {canSwitch && (
        <button
          type="button"
          className="camp-tile"
          onClick={onSwitch}
          title={label}
          aria-label={label}
          style={current ? ({ '--camp': current.color } as CSSProperties) : undefined}
        >
          <b>{current ? shortName(current.name) : <Icon name="swap" size={16} />}</b>
          <span>{current ? ROLE_CHIP[pinSlot(current)].replace(' it', '') : 'Switch'}</span>
        </button>
      )}
      {current && <CampaignPages campaign={current} sub={sub} here />}
    </div>
  )
}

function SwitchButton({ onClick, children }: { onClick: () => void; children: ReactNode }) {
  return (
    <button className="nav-link camp-switch" onClick={onClick} aria-haspopup="dialog">
      <span className="ico"><Icon name="swap" size={16} /></span>
      <span>{children}</span>
    </button>
  )
}
