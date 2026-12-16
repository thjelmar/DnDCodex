import { APP_NAME } from './lib/appName'
import { LogoMark } from './components/LogoMark'
import { useEffect, useRef, useState, Suspense, Component, type ReactNode, type ErrorInfo } from 'react'
import { HashRouter, Routes, Route, NavLink, Link, Navigate, useParams, useLocation, useNavigate } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from './db/db'
import { SearchPalette } from './components/SearchPalette'
import { DiceRoller } from './components/DiceRoller'
import { ConfirmProvider } from './components/ConfirmDialog'
import { AuthProvider, DemoPlayerAuth, useAuth } from './auth/AuthProvider'
import { SyncProvider } from './auth/SyncProvider'
import { AccountArea, TopbarSignIn } from './auth/AccountArea'
import { Icon } from './components/Icon'
import { CampaignTree } from './components/CampaignTree'
import { PinnedCampaigns } from './components/PinnedCampaigns'
import { useNavCollapsed } from './lib/useNavCollapsed'
import { NotificationBell } from './components/NotificationBell'
import { JoinCampaignModal } from './auth/JoinCampaignModal'
import { AddPlayerCampaignModal } from './components/AddPlayerCampaignModal'
import { PreferencesModal } from './components/PreferencesModal'
import { BugReportModal } from './components/BugReportModal'
import { installErrorLog, logBoundaryError } from './lib/errorLog'
import { installKeepFocusVisible } from './lib/keepFocusVisible'
import { isChunkLoadError } from './lib/chunkError'
import { lazyWithRetry } from './lib/lazyWithRetry'
import { PENDING_JOIN_KEY } from './lib/prefs'
import { HomePage } from './pages/HomePage'
import { useTopbarAutoHide } from './lib/useTopbarAutoHide'
import { isLegacyOrigin } from './lib/legacyOrigin'
import { DemoBanner, DemoBlockedToast, OldOriginNotice } from './components/DemoChrome'
import { libraryAvailable } from './lib/battleLibrary'
import { myMapsAvailable } from './lib/myMaps'
import { isDemo } from './lib/demo'
import { StorageGuard } from './components/StorageGuard'
import { purgeBlankDrafts, abandonOwnDrafts, resumeOwnDrafts, ownDraftIds } from './lib/drafts'
import type { Campaign } from './db/types'
import { useChangelogUnseen } from './lib/useChangelog'
import { useIsAdmin } from './lib/useIsAdmin'

// Route pages are code-split: each loads on first navigation, keeping the
// initial bundle (landing + app shell) small. The heavy deps (TipTap, the
// battle-map renderer, the bundled SRD monsters) ride along with the routes
// that use them instead of the first paint. Landing (HomePage) stays eager.
// Named exports are mapped to the default export React.lazy expects.
const CampaignsPage = lazyWithRetry(() => import('./pages/CampaignsPage').then((m) => ({ default: m.CampaignsPage })))
const BackupPage = lazyWithRetry(() => import('./pages/BackupPage').then((m) => ({ default: m.BackupPage })))
const TemplatesPage = lazyWithRetry(() => import('./pages/TemplatesPage').then((m) => ({ default: m.TemplatesPage })))
const BattleLibraryPage = lazyWithRetry(() => import('./pages/BattleLibraryPage').then((m) => ({ default: m.BattleLibraryPage })))
const BattleLibraryManagePage = lazyWithRetry(() => import('./pages/BattleLibraryManagePage').then((m) => ({ default: m.BattleLibraryManagePage })))
const CreditsPage = lazyWithRetry(() => import('./pages/CreditsPage').then((m) => ({ default: m.CreditsPage })))
const ChangelogPage = lazyWithRetry(() => import('./pages/ChangelogPage').then((m) => ({ default: m.ChangelogPage })))
const CampaignLayout = lazyWithRetry(() => import('./pages/CampaignLayout').then((m) => ({ default: m.CampaignLayout })))
const OverviewPage = lazyWithRetry(() => import('./pages/OverviewPage').then((m) => ({ default: m.OverviewPage })))
const SessionsPage = lazyWithRetry(() => import('./pages/SessionsPage').then((m) => ({ default: m.SessionsPage })))
const TimelinePage = lazyWithRetry(() => import('./pages/TimelinePage').then((m) => ({ default: m.TimelinePage })))
const NpcsPage = lazyWithRetry(() => import('./pages/NpcsPage').then((m) => ({ default: m.NpcsPage })))
const FamiliesPage = lazyWithRetry(() => import('./pages/FamiliesPage').then((m) => ({ default: m.FamiliesPage })))
const RaceGroupsPage = lazyWithRetry(() => import('./pages/RaceGroupsPage').then((m) => ({ default: m.RaceGroupsPage })))
const LocationsPage = lazyWithRetry(() => import('./pages/LocationsPage').then((m) => ({ default: m.LocationsPage })))
const ItemsPage = lazyWithRetry(() => import('./pages/ItemsPage').then((m) => ({ default: m.ItemsPage })))
const NotesPage = lazyWithRetry(() => import('./pages/NotesPage').then((m) => ({ default: m.NotesPage })))
const RollTablesPage = lazyWithRetry(() => import('./pages/RollTablesPage').then((m) => ({ default: m.RollTablesPage })))
const EncountersPage = lazyWithRetry(() => import('./pages/EncountersPage').then((m) => ({ default: m.EncountersPage })))
const GeneratorTablesPage = lazyWithRetry(() => import('./pages/GeneratorTablesPage').then((m) => ({ default: m.GeneratorTablesPage })))
const CombatTrackerPage = lazyWithRetry(() => import('./pages/CombatTrackerPage').then((m) => ({ default: m.CombatTrackerPage })))
const RunPage = lazyWithRetry(() => import('./pages/RunPage').then((m) => ({ default: m.RunPage })))
const GalleryPage = lazyWithRetry(() => import('./pages/GalleryPage').then((m) => ({ default: m.GalleryPage })))
const HandoutsPage = lazyWithRetry(() => import('./pages/HandoutsPage').then((m) => ({ default: m.HandoutsPage })))
const LootPage = lazyWithRetry(() => import('./pages/LootPage').then((m) => ({ default: m.LootPage })))
const MapPage = lazyWithRetry(() => import('./pages/MapPage').then((m) => ({ default: m.MapPage })))
const WorldMapPage = lazyWithRetry(() => import('./pages/WorldMapPage').then((m) => ({ default: m.WorldMapPage })))
const BattleMapPage = lazyWithRetry(() => import('./pages/BattleMapPage').then((m) => ({ default: m.BattleMapPage })))
const TagsPage = lazyWithRetry(() => import('./pages/TagsPage').then((m) => ({ default: m.TagsPage })))
const PlayerNotesPage = lazyWithRetry(() => import('./pages/PlayerNotesPage').then((m) => ({ default: m.PlayerNotesPage })))
const MyMapsPage = lazyWithRetry(() => import('./pages/MyMapsPage').then((m) => ({ default: m.MyMapsPage })))
const CharacterLibraryPage = lazyWithRetry(() => import('./pages/CharacterLibraryPage').then((m) => ({ default: m.CharacterLibraryPage })))
const PlayerCharactersPage = lazyWithRetry(() => import('./pages/PlayerCharactersPage').then((m) => ({ default: m.PlayerCharactersPage })))
const PlayerStoryPage = lazyWithRetry(() => import('./pages/PlayerStoryPage').then((m) => ({ default: m.PlayerStoryPage })))
const PlayerLootPage = lazyWithRetry(() => import('./pages/PlayerLootPage').then((m) => ({ default: m.PlayerLootPage })))
const PlayerGalleryPage = lazyWithRetry(() => import('./pages/PlayerGalleryPage').then((m) => ({ default: m.PlayerGalleryPage })))
const PlayerWorldMapPage = lazyWithRetry(() => import('./pages/PlayerWorldMapPage').then((m) => ({ default: m.PlayerWorldMapPage })))
const PlayerHandoutsPage = lazyWithRetry(() => import('./pages/PlayerHandoutsPage').then((m) => ({ default: m.PlayerHandoutsPage })))
const PlayerSessionPage = lazyWithRetry(() => import('./pages/PlayerSessionPage').then((m) => ({ default: m.PlayerSessionPage })))
const TicketsPage = lazyWithRetry(() => import('./pages/TicketsPage').then((m) => ({ default: m.TicketsPage })))
const DailyDuelPage = lazyWithRetry(() => import('./pages/DailyDuelPage').then((m) => ({ default: m.DailyDuelPage })))
const RoadmapPage = lazyWithRetry(() => import('./pages/RoadmapPage').then((m) => ({ default: m.RoadmapPage })))
const JoinLandingPage = lazyWithRetry(() => import('./pages/JoinLandingPage').then((m) => ({ default: m.JoinLandingPage })))

// Start capturing client errors as early as possible so a bug report includes
// whatever went wrong before the user opened the reporter.
installErrorLog()
installKeepFocusVisible()

// Shown while a code-split route chunk loads (usually a blink on first visit).
function RouteFallback() {
  return (
    <div className="route-fallback" role="status" aria-live="polite">
      <span className="route-spinner" aria-hidden />
      <span className="sr-only">Loading…</span>
    </div>
  )
}

// Catches a failed route render — most importantly a dynamic-import failure,
// which happens when the app is deployed while someone has an old tab open and
// the hashed chunk they request no longer exists. A reload fetches the fresh
// build and recovers; anything else shows a manual reload so the app never
// dead-ends.
//
// The matcher lives in lib/chunkError.ts so a test can import it.

// We reload at most once per short window, keyed on a timestamp rather than a
// one-shot flag. The old flag was set on the first reload and never cleared, so
// after a single recovery every later stale-chunk error in the same tab fell
// through to the manual notice. A timestamp ages out on its own: each genuine
// deploy gets a fresh auto-reload, while a chunk that's persistently broken (or
// a real render bug that rethrows at once) can't loop — the second failure lands
// inside the window and shows the manual prompt instead.
const CHUNK_RELOAD_AT = 'codex.chunkReloadAt'
const RELOAD_DEBOUNCE_MS = 10_000
class RouteBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  componentDidCatch(err: unknown, info: ErrorInfo) {
    // React swallows a caught error in production, so record it here or a bug
    // report filed from the fallback carries no trace of what threw.
    console.error('Route render failed:', err)
    logBoundaryError(err, info?.componentStack)

    if (!isChunkLoadError(String((err as Error)?.message || err))) return
    let last = 0
    try { last = Number(sessionStorage.getItem(CHUNK_RELOAD_AT)) || 0 } catch { /* storage blocked */ }
    if (Date.now() - last < RELOAD_DEBOUNCE_MS) return // just reloaded; don't loop
    try { sessionStorage.setItem(CHUNK_RELOAD_AT, String(Date.now())) } catch { /* storage blocked */ }
    window.location.reload()
  }
  render() {
    if (this.state.failed) {
      return (
        <div className="route-fallback route-error">
          <p>Something went wrong loading this page.</p>
          <button className="btn primary small" onClick={() => window.location.reload()}>Reload</button>
        </div>
      )
    }
    return this.props.children
  }
}

const isMac = typeof navigator !== 'undefined' && /Mac|iPod|iPhone|iPad/.test(navigator.platform)

const ellipsis: React.CSSProperties = {
  overflow: 'hidden',
  textOverflow: 'ellipsis',
  whiteSpace: 'nowrap',
}

/** A collapsible sidebar section with a heading toggle and a rotating caret. */
function SidebarSection({
  label,
  sectionKey,
  defaultOpen = true,
  children,
}: {
  label: string
  sectionKey: string
  defaultOpen?: boolean
  children: ReactNode
}) {
  const [open, toggle] = useNavCollapsed(sectionKey, defaultOpen)
  return (
    <>
      <button className="sidebar-heading sidebar-heading-btn" onClick={toggle} aria-expanded={open}>
        <span>{label}</span>
        <Icon name="chevron-right" size={12} color="currentColor" className={`sidebar-caret${open ? ' open' : ''}`} />
      </button>
      {open && children}
    </>
  )
}

function Sidebar({
  collapsed,
  onToggleCollapse,
  onOpenSearch,
  onOpenDice,
  onAddPlayerCampaign,
  onOpenPrefs,
  onOpenBug,
  onNavigate,
}: {
  collapsed: boolean
  onNavigate: () => void
  onToggleCollapse: () => void
  onOpenSearch: () => void
  onOpenDice: () => void
  onAddPlayerCampaign: () => void
  onOpenPrefs: () => void
  onOpenBug: () => void
}) {
  const { session } = useAuth()
  const changelogUnseen = useChangelogUnseen()
  // Only the maintainer sees the Tickets queue link (the queue itself is
  // server-protected; this just hides the nav entry). The server decides: see
  // useIsAdmin. No owner email is baked into the bundle.
  const isOwner = useIsAdmin(session?.access_token)
  // Most-recently-updated DM campaigns for quick access under the DM section.
  const recent = useLiveQuery(
    () =>
      db.campaigns
        .orderBy('updatedAt')
        .reverse()
        .filter((c) => !c.archived && c.role !== 'player')
        .limit(6)
        .toArray(),
    [],
  )

  return (
    // A tap on any link closes the mobile drawer, even when it points at the
    // page you're already on (no route change, so NavAutoClose wouldn't fire).
    // Section headers are buttons, not links, so they keep expanding in place (T-56).
    <nav className="sidebar" onClick={(e) => { if ((e.target as HTMLElement).closest('a')) onNavigate() }}>
      <div className="brand">
        <span className="glyph"><LogoMark size={27} /></span>
        <span>{APP_NAME}</span>
        <button
          className="sidebar-collapse-btn"
          onClick={onToggleCollapse}
          aria-label={collapsed ? 'Dock sidebar' : 'Collapse sidebar'}
          title={collapsed ? 'Dock sidebar' : 'Collapse sidebar'}
        >
          <Icon name={collapsed ? 'chevron-right' : 'chevron-left'} size={16} color="currentColor" />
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

      {/* App: settings, updates, roadmap, (owner-only) tickets, and report — a
          compact icon row; each has a tooltip + label for screen readers. */}
      <div className="sidebar-icons" role="group" aria-label="App">
        <NotificationBell />
        <button className="icon-btn" onClick={onOpenPrefs} data-tip="Preferences" aria-label="Preferences">
          <Icon name="settings" />
        </button>
        <NavLink to="/changelog" className={({ isActive }) => `icon-btn${isActive ? ' active' : ''}`} data-tip="What’s New" aria-label="What’s New">
          <Icon name="sparkles" />
          {changelogUnseen && <span className="nav-dot" aria-label="new updates" />}
        </NavLink>
        <NavLink to="/roadmap" className={({ isActive }) => `icon-btn${isActive ? ' active' : ''}`} data-tip="Roadmap" aria-label="Roadmap">
          <Icon name="map" />
        </NavLink>
        {isOwner && (
          <NavLink to="/tickets" className={({ isActive }) => `icon-btn${isActive ? ' active' : ''}`} data-tip="Tickets" aria-label="Tickets">
            <Icon name="inbox" />
          </NavLink>
        )}
        <button className="icon-btn" onClick={onOpenBug} data-tip="Report something" aria-label="Report something">
          <Icon name="bug" />
        </button>
      </div>

      <NavLink to="/" end className="nav-link" style={{ marginBottom: 2 }}>
        <span className="ico"><Icon name="home" /></span> Home
      </NavLink>

      {/* Daily Duel: public + local-only, so it's hidden in the demo. */}
      {!isDemo() && (
        <NavLink to="/daily" className="nav-link" style={{ marginBottom: 2 }}>
          <span className="ico"><Icon name="swords" /></span> Daily Duel
        </NavLink>
      )}

      {/* Pinned campaigns (T-230): at most one DM and one player campaign. */}
      <PinnedCampaigns />

      {/* The open campaign's pages (Prep / Run / World / Reference); renders
          only on /campaign/:id routes, and not for a pinned one. */}
      <CampaignTree />

      {/* DM: campaign creation & management */}
      <SidebarSection label="DM" sectionKey="dm">
        <CampaignsMenu recent={recent} />
        <ToolsMenu onOpenDice={onOpenDice} />
      </SidebarSection>

      {/* Player: campaigns you're playing in, each a notes home */}
      <SidebarSection label="Player" sectionKey="player">
        <PlayerNotesNav onAddPlayerCampaign={onAddPlayerCampaign} />
      </SidebarSection>

      <div className="sidebar-spacer" />
      <AccountArea />
      <div className="faint" style={{ fontSize: 11, padding: '0 8px' }}>
        Stored locally in your browser.
      </div>
      <div style={{ fontSize: 11, padding: '0 8px' }}>
        <NavLink to="/credits" className="faint">Credits</NavLink>
      </div>
    </nav>
  )
}

/** Collapsible DM "Campaigns" sub-menu: the all-campaigns page, new-campaign,
 *  and quick links to recent campaigns — tucked away so the nav stays tidy now
 *  that the Home page is the main launch point. Collapsed + remembered. */
function CampaignsMenu({ recent }: { recent: Campaign[] | undefined }) {
  const [open, toggle] = useNavCollapsed('campaigns', false)
  return (
    <>
      <button
        className="nav-link"
        onClick={toggle}
        aria-expanded={open}
        style={{ background: 'none', border: 'none', width: '100%', cursor: 'pointer', textAlign: 'left' }}
      >
        <span className="ico"><Icon name="book" /></span>
        <span>Campaigns</span>
        <Icon name="chevron-right" size={13} color="currentColor" className={`sidebar-caret${open ? ' open' : ''}`} />
      </button>
      {open && (
        <>
          <NavLink to="/campaigns" end className="nav-link" style={{ paddingLeft: 22, fontSize: 13.5 }}>
            <span className="ico"><Icon name="book" size={15} /></span> All campaigns
          </NavLink>
          <Link to="/campaigns?new=1" className="nav-link" style={{ paddingLeft: 22, fontSize: 13.5 }}>
            <span className="ico"><Icon name="plus" size={15} /></span> New campaign
          </Link>
          {recent?.map((c) => (
            <NavLink key={c.id} to={`/campaign/${c.id}`} className="nav-link" style={{ paddingLeft: 22, fontSize: 13.5 }}>
              <span className="ico" style={{ color: c.color }} aria-hidden>●</span>
              <span style={ellipsis}>{c.name}</span>
            </NavLink>
          ))}
        </>
      )}
    </>
  )
}

/** Collapsible DM "Tools" sub-menu: campaign-independent utilities.
 *  Collapsed by default (remembered per browser); the chevron signals it opens. */
function ToolsMenu({ onOpenDice }: { onOpenDice: () => void }) {
  const [open, toggle] = useNavCollapsed('tools', false)
  return (
    <>
      <button
        className="nav-link"
        onClick={toggle}
        aria-expanded={open}
        style={{ background: 'none', border: 'none', width: '100%', cursor: 'pointer', textAlign: 'left' }}
      >
        <span className="ico"><Icon name="tools" /></span>
        <span>Tools</span>
        <Icon name="chevron-right" size={13} color="currentColor" className={`sidebar-caret${open ? ' open' : ''}`} />
      </button>
      {open && (
        <>
          <button className="nav-link" style={{ background: 'none', border: 'none', width: '100%', cursor: 'pointer', textAlign: 'left', paddingLeft: 22, fontSize: 13.5 }} onClick={onOpenDice}>
            <span className="ico"><Icon name="dice" size={15} /></span> Dice Roller
          </button>
          <NavLink to="/tools/generators" className="nav-link" style={{ paddingLeft: 22, fontSize: 13.5 }}>
            <span className="ico"><Icon name="sparkles" size={15} /></span> Generators
          </NavLink>
          <NavLink to="/tools/templates" className="nav-link" style={{ paddingLeft: 22, fontSize: 13.5 }}>
            <span className="ico"><Icon name="copy" size={15} /></span> Templates
          </NavLink>
          {libraryAvailable() && (
            <NavLink to="/tools/battlemaps" className="nav-link" style={{ paddingLeft: 22, fontSize: 13.5 }}>
              <span className="ico"><Icon name="map" size={15} /></span> Battle map library
            </NavLink>
          )}
          {myMapsAvailable() && (
            <NavLink to="/tools/mymaps" className="nav-link" style={{ paddingLeft: 22, fontSize: 13.5 }}>
              <span className="ico"><Icon name="image" size={15} /></span> My maps
            </NavLink>
          )}
          <NavLink to="/tools/encounters" className="nav-link" style={{ paddingLeft: 22, fontSize: 13.5 }}>
            <span className="ico"><Icon name="tools" size={15} /></span> Encounter Builder
          </NavLink>
          <NavLink to="/tools/combat" className="nav-link" style={{ paddingLeft: 22, fontSize: 13.5 }}>
            <span className="ico"><Icon name="swords" size={15} /></span> Combat Tracker
          </NavLink>
        </>
      )}
    </>
  )
}

/** Lists the campaigns the player is playing in, plus add/join actions. */
function PlayerNotesNav({ onAddPlayerCampaign }: { onAddPlayerCampaign: () => void }) {
  const { user } = useAuth()
  const [joinOpen, setJoinOpen] = useState(false)
  const [open, toggle] = useNavCollapsed('playerCampaigns', false)
  const campaigns = useLiveQuery(
    () => db.campaigns.orderBy('name').filter((c) => !c.archived && c.role === 'player').toArray(),
    [],
  )
  const hasCampaigns = !!campaigns && campaigns.length > 0

  return (
    <>
      <NavLink to="/characters" className="nav-link" data-testid="nav-characters">
        <span className="ico"><Icon name="user" /></span>
        <span>My characters</span>
      </NavLink>
      {hasCampaigns && (
        <>
          <button
            className="nav-link"
            onClick={toggle}
            aria-expanded={open}
            style={{ background: 'none', border: 'none', width: '100%', cursor: 'pointer', textAlign: 'left' }}
          >
            <span className="ico"><Icon name="book" /></span>
            <span>Campaigns</span>
            <Icon name="chevron-right" size={13} color="currentColor" className={`sidebar-caret${open ? ' open' : ''}`} />
          </button>
          {open && campaigns!.map((c) => (
            <NavLink
              key={c.id}
              to={`/player/${c.id}`}
              className="nav-link"
              style={{ paddingLeft: 22, fontSize: 13.5 }}
            >
              <span className="ico" style={{ color: c.color }} aria-hidden>
                ●
              </span>
              <span style={ellipsis}>{c.name}</span>
            </NavLink>
          ))}
        </>
      )}
      <button
        className="nav-link"
        style={{ background: 'none', border: 'none', width: '100%', cursor: 'pointer', textAlign: 'left', color: 'var(--text-dim)' }}
        onClick={onAddPlayerCampaign}
      >
        <span className="ico"><Icon name="plus" /></span> Add a campaign
      </button>
      {user && (
        <button
          className="nav-link"
          style={{ background: 'none', border: 'none', width: '100%', cursor: 'pointer', textAlign: 'left', color: 'var(--text-dim)' }}
          onClick={() => setJoinOpen(true)}
        >
          <span className="ico"><Icon name="key" /></span> Join a campaign
        </button>
      )}
      {joinOpen && <JoinCampaignModal onClose={() => setJoinOpen(false)} />}
    </>
  )
}

const PURGE_DELAY_MS = 1500

/** Deletes blank drafts (T-125): when the user navigates away from a "New …" sheet
 *  they never filled in, and once at startup for drafts a closed tab left behind. */
function BlankDraftSweeper() {
  const { pathname } = useLocation()
  const first = useRef(true)
  useEffect(() => {
    if (first.current) {
      first.current = false
      void purgeBlankDrafts({ scope: 'stale' })
      return
    }
    // Wait out the editors' save debounce (about 500 ms), then look at the saved row,
    // so text typed just before leaving is not mistaken for a blank sheet.
    // Only the drafts that existed when the user left: one created since belongs to the new page.
    const only = ownDraftIds()
    if (!only.length) return
    const t = window.setTimeout(() => {
      void purgeBlankDrafts({ only, keepIfIn: window.location.hash })
    }, PURGE_DELAY_MS)
    return () => window.clearTimeout(t)
  }, [pathname])
  useEffect(() => {
    const onShow = (e: PageTransitionEvent) => {
      if (e.persisted) resumeOwnDrafts()
    }
    window.addEventListener('pagehide', abandonOwnDrafts)
    window.addEventListener('pageshow', onShow)
    return () => {
      window.removeEventListener('pagehide', abandonOwnDrafts)
      window.removeEventListener('pageshow', onShow)
    }
  }, [])
  return null
}

/** The path in the address bar right now. It runs ahead of useLocation while a
 *  navigation is pending (see NavAutoClose). */
function addressBarPath(): string {
  return window.location.hash.replace(/^#/, '').split(/[?#]/)[0] || '/'
}

/** Closes the mobile nav drawer whenever the route changes (e.g. a nav link is
 *  tapped), so the drawer never lingers over the page you just navigated to.
 *
 *  React Router runs each navigation as a transition: the URL changes at once,
 *  but the route (and useLocation) commits only once its code-split page has
 *  loaded. A drawer opened in that gap must stay open when that page arrives
 *  (T-171), so a commit for the path the address bar already showed when the
 *  drawer opened doesn't close it. */
function NavAutoClose({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { pathname } = useLocation()
  const openedAt = useRef<string | null>(null)
  useEffect(() => {
    openedAt.current = open ? addressBarPath() : null
  }, [open])
  useEffect(() => {
    if (openedAt.current === pathname) return
    onClose()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pathname])
  return null
}

// After signing in from a shared invite link, the OAuth round-trip drops the
// user back at the app root (the hash route is lost). If we stashed a pending
// invite code before redirecting, send them back to the join page — now signed
// in — to confirm and join. Runs eagerly (not inside a lazy route) so it catches
// the return regardless of where they land.
function PendingJoinResume() {
  const { user } = useAuth()
  const navigate = useNavigate()
  const { pathname } = useLocation()
  // Resume once per page load. Re-running on every route change would pull the
  // user back to the join prompt whenever they tried to leave it (T-57).
  const resumed = useRef(false)
  useEffect(() => {
    if (!user || resumed.current) return
    resumed.current = true
    let code: string | null = null
    try {
      code = localStorage.getItem(PENDING_JOIN_KEY)
    } catch {
      /* storage blocked */
    }
    if (!code) return
    // Already on the right join page (e.g. signed in without a redirect)? Leave it.
    if (pathname === `/join/${code}`) return
    navigate(`/join/${code}`)
  }, [user, pathname, navigate])
  return null
}

export function App() {
  const demo = isDemo()
  const legacy = !demo && isLegacyOrigin()
  const [searchOpen, setSearchOpen] = useState(false)
  const [diceOpen, setDiceOpen] = useState(false)
  // On narrow screens the sidebar becomes an off-canvas drawer; this tracks
  // whether it's slid in. It has no effect on desktop (the hamburger that sets
  // it is hidden there, and the sidebar stays docked).
  const [navOpen, setNavOpen] = useState(false)

  // Desktop: the sidebar can collapse to reclaim page width, with a left-edge
  // handle to click-expand or hover-peek. Persisted per browser. On mobile the
  // off-canvas drawer already serves this purpose, so the flag is inert there.
  const [collapsed, setCollapsed] = useState(() => {
    try {
      return localStorage.getItem('codex.sidebar.collapsed') === '1'
    } catch {
      return false
    }
  })
  useEffect(() => {
    try {
      localStorage.setItem('codex.sidebar.collapsed', collapsed ? '1' : '0')
    } catch {
      /* private mode — the collapse state just won't persist; harmless */
    }
  }, [collapsed])

  // Global shortcuts: Cmd/Ctrl+K search, Cmd/Ctrl+E dice roller, Cmd/Ctrl+G
  // generators, and Escape to close the mobile nav drawer.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        setSearchOpen((o) => !o)
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'e') {
        e.preventDefault()
        setDiceOpen((o) => !o)
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'g') {
        e.preventDefault()
        window.location.hash = '#/tools/generators'
      } else if (e.key === 'Escape') {
        setNavOpen(false)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  // Lock background scroll while the mobile drawer is open.
  useEffect(() => {
    document.body.classList.toggle('nav-open', navOpen)
    return () => document.body.classList.remove('nav-open')
  }, [navOpen])

  // Phone landscape: the top bar hides on scroll down and returns on scroll up.
  const appRef = useRef<HTMLDivElement>(null)
  const mainRef = useRef<HTMLElement>(null)
  useTopbarAutoHide(appRef, mainRef, navOpen)

  const [addPlayerOpen, setAddPlayerOpen] = useState(false)
  const [prefsOpen, setPrefsOpen] = useState(false)
  const [bugOpen, setBugOpen] = useState(false)
  // Opening a modal/panel from the sidebar should also dismiss the drawer so the
  // modal isn't hidden behind it on mobile.
  const closeNav = () => setNavOpen(false)
  const withClose = (fn: () => void) => () => {
    fn()
    closeNav()
  }

  return (
    <AuthProvider>
    <SyncProvider>
    <HashRouter>
      <ConfirmProvider>
        <NavAutoClose open={navOpen} onClose={closeNav} />
        <BlankDraftSweeper />
        <PendingJoinResume />
        <SearchPalette open={searchOpen} onClose={() => setSearchOpen(false)} />
        <DiceRoller open={diceOpen} onClose={() => setDiceOpen(false)} />
        <AddPlayerCampaignModal open={addPlayerOpen} onClose={() => setAddPlayerOpen(false)} />
        {prefsOpen && <PreferencesModal onClose={() => setPrefsOpen(false)} />}
        {bugOpen && <BugReportModal onClose={() => setBugOpen(false)} />}
        {demo && <DemoBanner />}
        {demo && <DemoBlockedToast />}
        {legacy && <OldOriginNotice />}
        <div
          ref={appRef}
          className="app"
          data-nav-open={navOpen ? 'true' : undefined}
          data-demo={demo || legacy ? 'true' : undefined}
          data-collapsed={collapsed ? 'true' : undefined}
        >
          {/* Mobile-only top bar: a hamburger to reveal the nav drawer, the
              brand (tap to go home), and a quick search. Hidden on desktop. */}
          <header className="topbar">
            <button
              className="topbar-burger"
              onClick={() => setNavOpen((o) => !o)}
              aria-label={navOpen ? 'Close menu' : 'Open menu'}
              aria-expanded={navOpen}
            >
              <Icon name={navOpen ? 'x' : 'menu'} color="currentColor" />
            </button>
            <Link to="/" className="topbar-brand" onClick={closeNav}>
              <span className="glyph" aria-hidden><LogoMark size={23} /></span>
              <span>{APP_NAME}</span>
            </Link>
            <TopbarSignIn />
            <button className="topbar-icon" onClick={withClose(() => setSearchOpen(true))} aria-label="Search">
              <Icon name="search" color="currentColor" />
            </button>
          </header>
          {/* Collapsed-sidebar edge handle (desktop only): click to re-dock,
              hover to peek the sidebar as an overlay. Hidden unless collapsed. */}
          <button
            className="sidebar-edge"
            onClick={() => setCollapsed(false)}
            aria-label="Expand sidebar"
            title="Expand sidebar"
          >
            <Icon name="chevron-right" size={14} color="currentColor" />
          </button>
          <Sidebar
            collapsed={collapsed}
            onToggleCollapse={() => setCollapsed((c) => !c)}
            onOpenSearch={withClose(() => setSearchOpen(true))}
            onOpenDice={withClose(() => setDiceOpen(true))}
            onAddPlayerCampaign={withClose(() => setAddPlayerOpen(true))}
            onOpenPrefs={withClose(() => setPrefsOpen(true))}
            onOpenBug={withClose(() => setBugOpen(true))}
            onNavigate={closeNav}
          />
          <div className="nav-scrim" onClick={closeNav} aria-hidden />
        <main className="main" ref={mainRef}>
          {/* Asks for persistent storage and shows the backup reminder (Security H6, T-158). */}
          <StorageGuard />
          <RouteBoundary>
          <Suspense fallback={<RouteFallback />}>
          <Routes>
            <Route path="/" element={<HomePage />} />
            <Route path="/campaigns" element={<CampaignsPage />} />
            <Route path="/backup" element={<BackupPage />} />
            <Route path="/changelog" element={<ChangelogPage />} />
            <Route path="/characters" element={<CharacterLibraryPage />} />
            <Route path="/credits" element={<CreditsPage />} />
            <Route path="/tickets" element={<TicketsPage />} />
            <Route path="/bug-reports" element={<Navigate to="/tickets" replace />} />
            <Route path="/daily" element={<DailyDuelPage />} />
            <Route path="/roadmap" element={<RoadmapPage onReport={() => setBugOpen(true)} />} />
            <Route path="/join/:code" element={<JoinLandingPage />} />
            <Route path="/tools/encounters" element={<EncountersPage />} />
            <Route path="/tools/generators" element={<GeneratorTablesPage />} />
            <Route path="/tools/templates" element={<TemplatesPage />} />
            <Route path="/tools/battlemaps" element={<BattleLibraryPage />} />
            <Route path="/tools/battlemaps/manage" element={<BattleLibraryManagePage />} />
            <Route path="/tools/mymaps" element={<MyMapsPage />} />
            <Route path="/tools/combat" element={<CombatTrackerPage />} />
            <Route path="/run/:campaignId" element={<RunPage />} />
            <Route path="/player/:campaignId" element={<PlayerNotesPage />} />
            <Route path="/player/:campaignId/characters" element={<PlayerCharactersPage />} />
            <Route path="/player/:campaignId/story" element={<PlayerStoryPage />} />
            <Route path="/player/:campaignId/session" element={<DemoPlayerAuth><PlayerSessionPage /></DemoPlayerAuth>} />
            <Route path="/player/:campaignId/handouts" element={<PlayerHandoutsPage />} />
            <Route path="/player/:campaignId/gallery" element={<PlayerGalleryPage />} />
            <Route path="/player/:campaignId/worldmap" element={<PlayerWorldMapPage />} />
            <Route path="/player/:campaignId/loot" element={<PlayerLootPage />} />
            {/* Battle maps are part of the live session now; old links land there. */}
            <Route path="/player/:campaignId/battlemap" element={<PlayerBattlemapRedirect />} />
            <Route path="/campaign/:campaignId" element={<CampaignLayout />}>
              <Route index element={<OverviewPage />} />
              <Route path="sessions" element={<SessionsPage />} />
              <Route path="timeline" element={<TimelinePage />} />
              <Route path="npcs" element={<NpcsPage />} />
              <Route path="families" element={<FamiliesPage />} />
              <Route path="races" element={<RaceGroupsPage />} />
              <Route path="locations" element={<LocationsPage />} />
              <Route path="items" element={<ItemsPage />} />
              <Route path="tables" element={<RollTablesPage />} />
              <Route path="map" element={<MapPage />} />
              <Route path="worldmap" element={<WorldMapPage />} />
              <Route path="battlemap" element={<BattleMapPage />} />
              <Route path="gallery" element={<GalleryPage />} />
              <Route path="handouts" element={<HandoutsPage />} />
              <Route path="loot" element={<LootPage />} />
              <Route path="tags" element={<TagsPage />} />
              <Route path="notes" element={<NotesPage />} />
            </Route>
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
          </Suspense>
          </RouteBoundary>
        </main>
        </div>
      </ConfirmProvider>
    </HashRouter>
    </SyncProvider>
    </AuthProvider>
  )
}

/** /player/:id/battlemap (from before maps moved into live sessions). */
function PlayerBattlemapRedirect() {
  const { campaignId } = useParams()
  return <Navigate to={`/player/${campaignId}/session`} replace />
}
