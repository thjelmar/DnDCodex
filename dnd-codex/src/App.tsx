import { APP_NAME } from './lib/appName'
import { LogoMark } from './components/LogoMark'
import { useEffect, useRef, useState, Suspense, Component, type ReactNode, type ErrorInfo } from 'react'
import { HashRouter, Routes, Route, Link, Navigate, useParams, useLocation, useNavigate } from 'react-router-dom'
import { SearchPalette } from './components/SearchPalette'
import { DiceRoller } from './components/DiceRoller'
import { TapRollToast } from './components/TapRoll'
import { useSharedCharacterSync } from './lib/useSharedCharacterSync'
import { ConfirmProvider } from './components/ConfirmDialog'
import { AuthProvider, DemoPlayerAuth, useAuth } from './auth/AuthProvider'
import { SyncProvider } from './auth/SyncProvider'
import { TopbarSignIn } from './auth/AccountArea'
import { Icon } from './components/Icon'
import { SideMenu } from './components/SideMenu'
import { CampaignSwitcher } from './components/CampaignSwitcher'
import { ToolsLayout } from './pages/ToolsLayout'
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
import { isDemo } from './lib/demo'
import { StorageGuard } from './components/StorageGuard'
import { purgeBlankDrafts, abandonOwnDrafts, resumeOwnDrafts, ownDraftIds } from './lib/drafts'
import { useIsPhone } from './lib/usePhone'

// Route pages are code-split: each loads on first navigation, keeping the
// initial bundle (landing + app shell) small. The heavy deps (TipTap, the
// battle-map renderer, the bundled SRD monsters) ride along with the routes
// that use them instead of the first paint. Landing (HomePage) stays eager.
// Named exports are mapped to the default export React.lazy expects.
const PlayersPage = lazyWithRetry(() => import('./pages/PlayersPage').then((m) => ({ default: m.PlayersPage })))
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
  useSharedCharacterSync() // T-270: keep the Game Master's copy of the active character current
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

  // The icon strip is for a computer; the phone's drawer always shows the whole menu.
  const phone = useIsPhone()
  const [switcherOpen, setSwitcherOpen] = useState(false)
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
        <TapRollToast />
        {switcherOpen && (
          <CampaignSwitcher onClose={() => setSwitcherOpen(false)} onAddPlayerCampaign={() => setAddPlayerOpen(true)} />
        )}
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
            <Link to="/" className="topbar-brand" aria-label={`${APP_NAME}, go to Home`} onClick={closeNav}>
              <span className="glyph" aria-hidden><LogoMark size={23} /></span>
              <span>{APP_NAME}</span>
            </Link>
            <TopbarSignIn />
            <button className="topbar-icon" onClick={withClose(() => setSearchOpen(true))} aria-label="Search">
              <Icon name="search" color="currentColor" />
            </button>
          </header>
          <SideMenu
            strip={collapsed && !phone}
            onToggleCollapse={() => setCollapsed((c) => !c)}
            onOpenSearch={withClose(() => setSearchOpen(true))}
            onOpenDice={withClose(() => setDiceOpen(true))}
            onOpenPrefs={withClose(() => setPrefsOpen(true))}
            onOpenBug={withClose(() => setBugOpen(true))}
            onSwitchCampaign={withClose(() => setSwitcherOpen(true))}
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
            {/* Home lists every campaign now (T-269); old links land there. */}
            <Route path="/campaigns" element={<CampaignsRedirect />} />
            <Route path="/backup" element={<BackupPage />} />
            <Route path="/changelog" element={<ChangelogPage />} />
            <Route path="/characters" element={<CharacterLibraryPage />} />
            <Route path="/credits" element={<CreditsPage />} />
            <Route path="/tickets" element={<TicketsPage />} />
            <Route path="/bug-reports" element={<Navigate to="/tickets" replace />} />
            <Route path="/daily" element={<DailyDuelPage />} />
            <Route path="/roadmap" element={<RoadmapPage onReport={() => setBugOpen(true)} />} />
            <Route path="/join/:code" element={<JoinLandingPage />} />
            <Route path="/tools" element={<ToolsLayout />}>
              <Route index element={<Navigate to="/tools/generators" replace />} />
              <Route path="encounters" element={<EncountersPage />} />
              <Route path="generators" element={<GeneratorTablesPage />} />
              <Route path="templates" element={<TemplatesPage />} />
              <Route path="battlemaps" element={<BattleLibraryPage />} />
              <Route path="battlemaps/manage" element={<BattleLibraryManagePage />} />
              <Route path="mymaps" element={<MyMapsPage />} />
              <Route path="combat" element={<CombatTrackerPage />} />
            </Route>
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
              <Route path="players" element={<PlayersPage />} />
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

/** /campaigns, keeping ?new=1 (which opens the new-campaign dialog). */
function CampaignsRedirect() {
  const { search } = useLocation()
  return <Navigate to={{ pathname: '/', search }} replace />
}

/** /player/:id/battlemap (from before maps moved into live sessions). */
function PlayerBattlemapRedirect() {
  const { campaignId } = useParams()
  return <Navigate to={`/player/${campaignId}/session`} replace />
}
