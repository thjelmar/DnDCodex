import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { flushSync } from 'react-dom'
import { createPortal } from 'react-dom'
import { Link, useSearchParams } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, newId } from '../db/db'
import { createImage, createScene, deleteImage, deleteScene, updateCampaign, updateScene } from '../db/repo'
import { deleteMapImage, downloadMapDataUrl } from '../lib/mapStorage'
import { importMapImage } from '../lib/mapImport'
import { useCampaign } from './CampaignLayout'
import { Peek, type PeekKind } from './RunPage'
import { Tabletop } from '../components/Tabletop'
import { TokenStatusCard, hasFloatingStatus } from '../components/TokenStatusCard'
import { SidePanel } from '../components/SidePanel'
import { BattleLibrary } from '../components/BattleLibrary'
import { CreditText } from '../components/CreditText'
import { libraryAvailable } from '../lib/battleLibrary'
import { useFromMyMaps } from '../components/MyMaps'
import { useDd2vttImport } from '../components/Dd2vttImport'
import { FloorBar } from '../components/FloorBar'
import { floorName, floorsOf } from '../lib/floors'
import { placeOnFloor } from '../lib/floorMove'
import { DmBoardDoors } from '../components/DmBoardDoors'
import { toggleWithSwing, useDoorSwings } from '../components/DoorArt'
import { useWallEditor, WallEditBar } from '../components/WallEditor'
import type { WallData } from '../lib/wallEdit'
import { usePublisher } from '../lib/libraryPublish'
import { PublishToLibraryModal } from '../components/LibraryPublish'
import { EntityImage } from '../components/EntityImage'
import { NumberField } from '../components/NumberField'
import { useConfirm } from '../components/ConfirmDialog'
import { DrawBar } from '../components/battlemap/DrawBar'
import { DRAW_COLORS, DRAW_WIDTHS, type DrawTool } from '../lib/drawings'
import { Icon } from '../components/Icon'
import { BmIcon, type BmIconName } from '../components/battlemap/BmIcon'
import { BmMenu } from '../components/battlemap/BmMenu'
import { Inspector, TokenRow, type RunTab, type RunStudioCtx } from '../components/battlemap/Inspector'
import { useInspectorWindow } from '../components/battlemap/useInspectorWindow'
import { useMapClearRight } from '../lib/usePanelPlacement'
import { TurnStrip } from '../components/battlemap/TurnStrip'
import { GroupBox } from '../components/battlemap/GroupBox'
import {
  addGroupToInitiative,
  combatantOf,
  createGroup,
  groupInInitiative,
  memberHp,
  reconcileGroups,
  removeGroupFromInitiative,
  rollGroupInit,
  setGroupHp,
  setGroupInit,
  ungroup,
  type GroupState,
} from '../lib/battleGroups'
import { formatBytes, processImageFile } from '../lib/image'
import { detectGrid } from '../lib/gridDetect'
import { draftSight, useDmLiveScene } from './useDmLiveScene'
import { addSeen, autoFogOn, isPartyToken, mapBounds, sightBlockers, viewersOf } from '../lib/sight'
import { glowsOf } from '../lib/light'
import { useSensedTokens } from '../lib/useSensed'
import { LightingLayer } from '../components/LightingLayer'
import { useStill } from '../lib/motion'
import { LightBar, LightingSettings, TokenLighting, useLightTool } from '../components/LightingControls'
import { dmMovePlayerTemplate, dmRemovePlayerTemplate, dmRestorePlayerTemplate, usePlayerTemplates } from '../auth/liveScene'
import { usePings } from '../lib/usePings'
import { useAuth } from '../auth/AuthProvider'
import { useRegisterSceneEditor } from './LiveSceneKeeper'
import { useCarriedFullScreen, useKeepFullScreen, type KeepFullScreen } from '../lib/useFullscreen'
import { useMediaQuery } from '../lib/useMediaQuery'
import { isIphoneSafari, isStandalone } from '../lib/standalone'
import { PHONE_QUERY, useIsPhone, useIsPhoneLandscape } from '../lib/usePhone'
import { useCombat, combatantFromNpc, ConditionPicker } from '../components/CombatRoster'
import { setRevealPreview } from '../lib/revealContext'
import { useConfirmReveal } from '../lib/revealGuard'
import { activeIds, getCombat, type CombatState, makeCombatant, resortKeepTurn, rollInitiative, type Combatant } from '../lib/combat'
import { deleteToken, restoreToken } from '../lib/tokenHistory'
import { tokenCombat } from '../lib/tokenCombat'
import {
  MAP_MAX_DIM,
  TOKEN_COLORS,
  TOKEN_SIZES,
  boardCellKeys,
  defaultGrid,
  gridFromBox,
  round2,
  normalizeOffset,
  snapCenterToCell,
  playerVisibleTokens,
  dragSharedWithPlayers,
} from '../lib/tabletop'
import { TokenIconPicker } from '../components/TokenIcon'
import { getThumbnail } from '../lib/thumbnail'
import { withNpcImage } from '../lib/npcTokenArt'
import { EMOJI_TOKEN_ICONS, GENERIC_TOKEN_ICON, npcTokenIcon, pickTokenIcon } from '../lib/tokenIcons'
import { BoardOverlays, type RangeRing } from '../components/BoardOverlays'
import { COMMON_SPELLS, TEMPLATE_PRESETS, spellsMentioned } from '../data/templatePresets'
import { cleanTerrain, terrainTags, MIN_FOOTPRINT, MAX_FOOTPRINT } from '../lib/terrain'
import { ringSquares, type RingDiagonals } from '../lib/rangeRing'
import { dmSide, ringObstacles, type ObstacleToken } from '../lib/rangeObstacles'
import { TokenCard } from '../components/battlemap/TokenCard'
import { DoorPopup } from '../components/battlemap/DoorPopup'
import { useKeptState, useKeptStore, type KeptState } from '../lib/useKeptState'
import { tokenCardData } from '../lib/tokenCard'
import { KindChips, SectionHead, type KindFilter } from '../components/battlemap/KindSections'
import { TOKEN_KINDS, normalizeKind, resolveKind } from '../lib/tokenKind'
import { DEPTH_LIMIT_MESSAGE, MAX_DOOR_DEPTH, atDoorDepthLimit, doorLinkPatch, doorLinkState, doorTarget, doorTokenDefaults, enterDoor, leaveDoor, leaveOrigin, type DoorTrail } from '../lib/doorToken'
import type { DoorArrival } from '../lib/liveDoor'
import { moveParty } from '../lib/doorParty'
import { play, reducedMotion } from '../components/WorldMapStage'
import { clipBoard, doorBoard } from '../lib/doorZoom'
import type { Campaign, Id, Scene, SceneFog, SceneDrawing, SceneGrid, SceneGroup, SceneLightSource, SceneTemplate, SceneToken, SceneWall, SceneWallDoor, TemplateShape, TokenCombat, TokenKind, TokenShape, TokenTerrain } from '../db/types'

/** Quick-add palette for non-NPC object tokens (T-21). Each drops a labeled,
 *  emoji-faced token; squares read better for built things (boats, doors). */
/** localStorage flag: the "Rotate for more room" chip shows once per device. */
const ROTATE_HINT_KEY = 'codex-bm-rotate-hint'
/** localStorage flag: the "Install for full screen" card shows once per device (iPhone Safari only). */
const INSTALL_HINT_KEY = 'codex-install-hint'

const TOKEN_PRESETS: { label: string; icon: string; shape: TokenShape }[] = [
  { label: 'Horse', icon: '🐴', shape: 'circle' },
  { label: 'Boat', icon: '⛵', shape: 'square' },
  { label: 'Wagon', icon: '🛒', shape: 'square' },
  { label: 'Crate', icon: '📦', shape: 'square' },
  { label: 'Chest', icon: '🧰', shape: 'square' },
  { label: 'Door', icon: '🚪', shape: 'square' },
  { label: 'Campfire', icon: '🔥', shape: 'circle' },
  { label: 'Rock', icon: '🪨', shape: 'circle' },
  { label: 'Tree', icon: '🌲', shape: 'circle' },
  { label: 'Trap', icon: '⚠️', shape: 'square' },
  { label: 'Flag', icon: '🚩', shape: 'square' },
  { label: 'Remains', icon: '💀', shape: 'circle' },
]
import { SessionNotesPanel } from './SessionNotesPanel'

// Palette for area templates (distinct from token colors: warmer, "spell effect").
const TEMPLATE_COLORS = ['#ef4444', '#f59e0b', '#a855f7', '#22c55e', '#3b82f6']
// Shapes offered, each with a tiny SVG glyph for its toolbar button.
const TEMPLATE_SHAPES: { shape: TemplateShape; label: string; glyph: JSX.Element }[] = [
  { shape: 'circle', label: 'Circle', glyph: <circle cx={8} cy={8} r={6} /> },
  { shape: 'cone', label: 'Cone', glyph: <polygon points="8,2 14,14 2,14" /> },
  { shape: 'line', label: 'Line', glyph: <rect x={2} y={6} width={12} height={4} /> },
  { shape: 'cube', label: 'Cube', glyph: <rect x={3} y={3} width={10} height={10} /> },
]

// Battle Map tab: the built-in VTT. A scene list on the left; the selected
// scene's board, grid calibration, and tokens on the right. Scenes sync and back
// up like any other campaign record. One map at a time can be shown to players
// live (see useDmLiveScene); "Preview as player" shows what they'd see.

export function BattleMapPage() {
  const campaign = useCampaign()
  const scenes = useLiveQuery(
    () => db.scenes.where('campaignId').equals(campaign.id).sortBy('name'),
    [campaign.id],
  )

  const [searchParams] = useSearchParams()
  const sel = searchParams.get('sel')
  const [selectedId, setSelectedId] = useState<string | null>(() => sel)
  const selected = scenes?.find((s) => s.id === selectedId) ?? null
  // Changing maps from full screen stays in full screen (T-234): every change of map
  // below calls carryTo first.
  const fullScreen = useKeepFullScreen(selected?.id)
  const { carryTo } = fullScreen
  // The side panel and notes stay as they were when the map changes (T-238).
  const panels = useKeptStore()
  useEffect(() => {
    if (!sel) return
    carryTo(sel)
    setSelectedId(sel)
  }, [sel, carryTo])

  // Doors (T-218): the maps the DM opened through doors, oldest first. Picking a map
  // from the list or the switcher starts over, so the trail never describes a path
  // the DM did not walk.
  const [trail, setTrail] = useState<DoorTrail>([])
  const zoomRef = useRef<HTMLDivElement>(null)
  const zooming = useRef(false)
  const calmRef = useRef(false)
  calmRef.current = !!campaign.reduceEffects
  // The door move that opened the map on screen (T-219). The editor pushes it to players
  // when the map the DM came from was the one on show.
  const [arrival, setArrival] = useState<DoorArrival | null>(null)
  // A plain message for the DM when a door can't open (T-222). It lives only in this DM page.
  const [doorNote, setDoorNote] = useState<string | null>(null)
  const pickScene = useCallback((id: string | null) => { if (id) carryTo(id); setDoorNote(null); setTrail([]); setArrival(null); setMoved(null); setSelectedId(id) }, [carryTo])
  // Tokens the party just moved onto the map now opening (T-221), used until the saved map catches up.
  const [moved, setMoved] = useState<{ sceneId: string; tokens: SceneToken[] } | null>(null)
  useEffect(() => {
    if (moved && selected?.id === moved.sceneId && JSON.stringify(selected.tokens) === JSON.stringify(moved.tokens)) setMoved(null)
  }, [moved, selected])
  const sceneIds = useMemo(() => (scenes ?? []).map((s) => s.id), [scenes])

  /** Swap to another map with the world map's zoom: the shown board zooms away, the next
   *  one grows in. Reduced-motion users get an instant swap. */
  const zoomTo = useCallback(async (kind: 'in' | 'out', swap: () => void) => {
    if (zooming.current) return
    // Only the map board zooms (T-225); the rest of the editor stays still.
    const board = doorBoard(zoomRef.current)
    if (!board || reducedMotion() || calmRef.current) { swap(); return }
    zooming.current = true
    let unclip = clipBoard(board)
    try {
      const r = board.getBoundingClientRect()
      const tok = board.querySelector('.tabletop-token.selected')?.getBoundingClientRect()
      const origin = tok && kind === 'in'
        ? { x: tok.left + tok.width / 2 - r.left, y: tok.top + tok.height / 2 - r.top }
        : { x: r.width / 2, y: r.height / 2 }
      if (kind === 'in') await play('open', board, undefined, origin)
      else await play('close', undefined, board, origin, true)
      // The finished zoom-out keeps the old board hidden while the next one mounts.
      const old = board.getAnimations()
      flushSync(swap)
      // The next map mounts its own board; zoom that one (or the same one if it was kept).
      const next = doorBoard(zoomRef.current) ?? board
      unclip(); unclip = clipBoard(next)
      if (kind === 'in') await play('open', undefined, next, origin)
      else await play('close', next, undefined, origin)
      for (const a of old) { try { a.cancel() } catch { /* already gone */ } }
    } finally {
      unclip()
      zooming.current = false
    }
  }, [])

  /** The party's tokens follow the DM through a door (T-221): they leave one map and appear
   *  on the other. Returns the step that saves both maps, run as the maps swap. */
  const partyChange = useCallback((fromId: string, toId: string) => () => {
    const from = scenes?.find((s) => s.id === fromId)
    const to = scenes?.find((s) => s.id === toId)
    if (!from || !to) return
    const m = moveParty(from, to)
    if (!m.moved) return
    void updateScene(from.id, { tokens: m.fromTokens })
    void updateScene(to.id, { tokens: m.toTokens })
    // The next editor mounts before the saved maps reload, so hand it the moved tokens.
    setMoved({ sceneId: to.id, tokens: m.toTokens })
  }, [scenes])

  const openDoor = useCallback((fromId: string, token: SceneToken) => {
    if (atDoorDepthLimit(trail) && doorTarget(token, fromId, sceneIds)) { setDoorNote(DEPTH_LIMIT_MESSAGE); return }
    const step = enterDoor(trail, fromId, token, sceneIds)
    if (!step) return
    setDoorNote(null)
    const origin = { col: token.col, row: token.row }
    const party = partyChange(fromId, step.sceneId)
    void zoomTo('in', () => {
      carryTo(step.sceneId)
      party()
      setTrail(step.trail)
      setArrival({ id: crypto.randomUUID(), kind: 'enter', fromSceneId: fromId, toSceneId: step.sceneId, origin })
      setSelectedId(step.sceneId)
    })
  }, [trail, sceneIds, zoomTo, partyChange, carryTo])

  const leave = useCallback(() => {
    const step = leaveDoor(trail, sceneIds)
    if (!step) return
    setDoorNote(null)
    const from = selectedId
    if (!from) return
    const origin = leaveOrigin(scenes?.find((s) => s.id === step.sceneId)?.tokens ?? [], from)
    const party = partyChange(from, step.sceneId)
    void zoomTo('out', () => {
      carryTo(step.sceneId)
      party()
      setTrail(step.trail)
      setArrival({ id: crypto.randomUUID(), kind: 'leave', fromSceneId: from, toSceneId: step.sceneId, origin })
      setSelectedId(step.sceneId)
    })
  }, [trail, sceneIds, zoomTo, selectedId, scenes, partyChange, carryTo])

  async function add() {
    const s = await createScene(campaign.id, { name: `Battle Map ${(scenes?.length ?? 0) + 1}` }, { draft: true })
    pickScene(s.id)
  }

  // Map library panel (hidden in the demo and when there is no backend).
  const [libOpen, setLibOpen] = useState(false)
  const canBrowse = libraryAvailable()
  // "From My maps" (T-231): the user's own saved maps, copied into this campaign.
  const myMaps = useFromMyMaps(campaign.id, (scene) => pickScene(scene.id))
  const floorCtx = useMemo(() => (selected && scenes ? { scene: selected, scenes } : null), [selected, scenes])
  const [importNote, setImportNote] = useState<string | null>(null)
  const dd2vtt = useDd2vttImport(campaign.id, (scene, note) => { setImportNote(note ?? null); pickScene(scene.id) }, floorCtx)
  // Floors (T-274): a switch is a map change that players follow when the DM was showing the old floor.
  const switchFloor = useCallback((id: string) => {
    if (!selected || id === selected.id) return
    carryTo(id)
    setDoorNote(null)
    setMoved(null)
    setArrival({ id: crypto.randomUUID(), kind: 'floor', fromSceneId: selected.id, toSceneId: id, origin: null })
    setSelectedId(id)
  }, [selected, carryTo])
  const publisher = usePublisher()
  const [publishOpen, setPublishOpen] = useState(false)
  const [publishedNote, setPublishedNote] = useState<string | null>(null)

  return (
    // While a map is open the list collapses into a switcher in the editor
    // header, so the board gets the whole width instead of a tall, mostly-empty
    // column beside it; the list only shows when nothing is open.
    <div className={`battlemap-page${selected ? ' editing bm-page' : ''}`}>
      {!selected && (
        <div className="battlemap-maps">
          <button className="btn primary" style={{ width: '100%', marginBottom: 12 }} onClick={add}>
            <Icon name="plus" size={15} color="inherit" /> New Battle Map
          </button>
          {canBrowse && (
            <button className="btn" style={{ width: '100%', marginBottom: 12 }} onClick={() => setLibOpen(true)}>
              <Icon name="map" size={15} /> Browse library
            </button>
          )}
          {myMaps.open && (
            <button className="btn" style={{ width: '100%', marginBottom: 12 }} onClick={() => myMaps.open?.()}>
              <Icon name="image" size={15} /> From My maps
            </button>
          )}
          <button className="btn" style={{ width: '100%', marginBottom: 12 }} onClick={dd2vtt.open} data-testid="dd2vtt-open">
            <Icon name="upload" size={15} /> Import Dungeondraft map
          </button>
          {scenes?.length === 0 && <p className="faint">No battle maps yet.</p>}
          {scenes?.map((s) => (
            <div
              key={s.id}
              className="list-row"
              style={{ cursor: 'pointer', borderColor: s.id === selectedId ? 'var(--accent)' : undefined }}
              onClick={() => pickScene(s.id)}
            >
              <div className="title">{s.name}</div>
              <span className="faint" style={{ fontSize: 12 }}>
                {s.tokens.length} token{s.tokens.length === 1 ? '' : 's'}
              </span>
            </div>
          ))}
          <details className="bm-howto" data-testid="door-howto">
            <summary>How doors work</summary>
            <p className="faint">A door lets you walk the party from one map into another, such as from a town into a tavern.</p>
            <ol>
              <li>Open the town map. Choose <strong>Add object</strong>, then <strong>Map door</strong>, and put the door on the building.</li>
              <li>A new door starts hidden, so players can't see it. Use the hide switch when you want them to.</li>
              <li>With the door selected, pick the building's map in <strong>Leads to</strong>.</li>
              <li>To go in, double-click the door or press <strong>Open map</strong>. The map zooms in. If this map is on show to players, they zoom in with you.</li>
              <li>To come back out, press <strong>Leave</strong> at the top of the map. Players zoom back out with you.</li>
            </ol>
            <p className="faint">Your players never see where a door leads. You can go up to {MAX_DOOR_DEPTH} doors deep. If you delete the map a door leads to, the door shows as not linked until you pick another map.</p>
          </details>
        </div>
      )}

      <div style={{ minWidth: 0 }}>
        {publishNote(publishedNote, () => setPublishedNote(null), !!selected)}
        {importNote && (
          <p className="bm-toast" role="status" style={{ fontSize: 13, margin: '8px 0' }} data-testid="import-note">
            {importNote} <button className="btn ghost small" onClick={() => setImportNote(null)}>Dismiss</button>
          </p>
        )}
        {selected ? (
          <div ref={zoomRef} className="bm-zoom" data-testid="bm-zoom">
          <SceneEditor
            key={selected.id}
            campaign={campaign}
            scene={moved?.sceneId === selected.id ? { ...selected, tokens: moved.tokens } : selected}
            onDeleted={() => pickScene(null)}
            scenes={scenes ?? []}
            onOpenDoor={(t) => openDoor(selected.id, t)}
            arrival={arrival}
            onSelectScene={pickScene}
            onNewScene={add}
            onBrowseLibrary={canBrowse ? () => setLibOpen(true) : undefined}
            onFromMyMaps={myMaps.open}
            onImportDd2vtt={dd2vtt.open}
            fullScreen={fullScreen}
            panels={panels}
            doorBar={
              <>
                {selected && scenes && <FloorBar scene={selected} scenes={scenes} onSwitch={switchFloor} onAddFloor={dd2vtt.openAsFloor} />}
                {doorNote && <p className="bm-door-note" role="status" data-testid="door-note">{doorNote}</p>}
                {trail.length > 0 && (
                  <div className="bm-trail" data-testid="door-trail">
                    <button className="btn small bm-leave" data-testid="door-leave" onClick={leave}
                      aria-label="Leave this map and go back to the map you came from">
                      <Icon name="chevron-left" size={16} color="inherit" /> Leave
                    </button>
                    <nav className="wm-breadcrumb" aria-label="Maps you opened through doors">
                      {[...trail, selected.id].map((id, i, all) => {
                        const name = scenes?.find((x) => x.id === id)?.name?.trim() || 'Map'
                        const last = i === all.length - 1
                        return (
                          <span key={i} className="wm-crumb-part">
                            {i > 0 && <span className="wm-crumb-sep" aria-hidden>/</span>}
                            {last ? <span className="wm-crumb-current" data-testid="door-level" aria-current="page">{name}</span> : <span className="faint">{name}</span>}
                          </span>
                        )
                      })}
                    </nav>
                  </div>
                )}
              </>
            }
            onPublishToLibrary={publisher && selected?.imageId ? () => setPublishOpen(true) : undefined}
            studio
          />
          </div>
        ) : (
          <div className="empty">
            <div className="big"><Icon name="map" size={40} strokeWidth={1.4} /></div>
            <p>Create a battle map, upload a map image, line up the grid, and drop tokens on it.</p>
          </div>
        )}
      </div>
      {publishOpen && selected && (
        <PublishToLibraryModal
          scene={selected}
          onClose={() => setPublishOpen(false)}
          onDone={(t, newVersion) => {
            setPublishOpen(false)
            setPublishedNote(`${newVersion ? `Saved v${t.version} of` : 'Saved a draft of'} “${t.title}”.`)
          }}
        />
      )}
      {myMaps.panel}
      {dd2vtt.panel}
      {libOpen && (
        <SidePanel title="Battle map library" onClose={() => setLibOpen(false)}>
          <BattleLibrary
            campaignId={campaign.id}
            onUsed={(scene) => {
              carryTo(scene.id)
              setSelectedId(scene.id)
              setLibOpen(false)
            }}
          />
        </SidePanel>
      )}
    </div>
  )
}

/**
 * The DM's editor for one battle map. Used by the Battle Map tab and by Run
 * mode (which passes its selected session so full screen's notes follow it).
 */
/** One undoable change on the board (T-99). */
interface HistoryEntry {
  undo: () => void
  redo: () => void
}
const HISTORY_LIMIT = 30
/** Longest edge of the preview a token wears on the DM's board. */
const TOKEN_ART_PX = 256

export function SceneEditor({
  campaign,
  scene,
  onDeleted,
  notesSessionId,
  compact = false,
  scenes,
  onSelectScene,
  onOpenDoor,
  arrival,
  onNewScene,
  onBrowseLibrary,
  onFromMyMaps,
  onImportDd2vtt,
  fullScreen,
  panels,
  doorBar,
  onPublishToLibrary,
  studio = false,
  runKit,
}: {
  campaign: Campaign
  scene: Scene
  onDeleted: () => void
  /** Session whose notes the full-screen notes panel opens on (default: newest). */
  notesSessionId?: Id | null
  /** Embedded in a narrower pane (Run mode): start with the side panel closed. */
  compact?: boolean
  /** All of the campaign's maps, for the header switcher (Battle Map tab only;
   *  omitted in Run mode). When given, the header shows a map picker + New. */
  scenes?: Scene[]
  onSelectScene?: (id: string) => void
  /** Opens the map a door token leads to (Battle Map tab only; Run mode leaves it out). */
  onOpenDoor?: (door: SceneToken) => void
  /** The door move that opened this map (T-219), pushed to players if the map the DM came from was on show. */
  arrival?: DoorArrival | null
  onNewScene?: () => void
  /** Opens the map library panel (omitted when the library is unavailable). */
  onBrowseLibrary?: () => void
  /** Opens the "From My maps" panel (omitted in the demo). */
  onFromMyMaps?: () => void
  /** Opens the Dungeondraft import panel (Battle Map tab only). */
  onImportDd2vtt?: () => void
  /** Keeps full screen when the parent swaps this editor for another map's. */
  fullScreen?: KeepFullScreen
  /** Keeps the side panel as it was when the parent swaps this editor for another map's. */
  panels?: KeptState
  /** The door trail and messages (Battle Map tab): above the editor, and inside it in full screen. */
  doorBar?: ReactNode
  /** Opens the publish form (publishers only). */
  onPublishToLibrary?: () => void
  /** The round 2 layout: one top bar, a tool rail, an edge-to-edge board and a
   *  tabbed inspector. Run mode keeps the compact classic layout (false). */
  studio?: boolean
  /** Run mode on a phone: the board is always full screen (no toggle), and the inspector
   *  drawer also holds Run mode's own sections (combat, notes, dice and so on). */
  runKit?: {
    tabs: RunTab[]
    /** Leaves the map for Run mode's Notes page. */
    onBack: () => void
    /** Desktop and tablet: the panel docks beside the map (a drawer at 1050px and narrower),
     *  the three scene tabs fold into one Scene tab, and the studio shows Run mode's own top bar. */
    docked?: boolean
    /** Docked only: the start of the top bar (exit, campaign, session switcher). */
    topStart?: ReactNode
    /** Docked only: the end of the top bar (live session control). */
    topEnd?: ReactNode
    /** Docked only: the In play rail button and flyout. */
    play?: { count: number; content: ReactNode }
    /** Docked only: after the map switcher in the top bar (the run timer). */
    topMid?: ReactNode
    /** Docked only: floats at the top left of the map (the voice roster). */
    mapOverlay?: ReactNode
    /** The id of the tab that holds the full dice roller. */
    diceTabId?: string
  }
}) {
  const confirm = useConfirm()
  const fileRef = useRef<HTMLInputElement>(null)
  const centerRef = useRef({ x: scene.width / 2, y: scene.height / 2 })

  // Local draft, saved on a short debounce (same model as the other editors).
  const [name, setName] = useState(scene.name)
  // "Reduce effects for everyone" (T-250). Kept here too so it still works in the demo, which saves nothing.
  const [reduceEffects, setReduceEffects] = useState(!!campaign.reduceEffects)
  useEffect(() => setReduceEffects(!!campaign.reduceEffects), [campaign.reduceEffects])
  const still = useStill(reduceEffects)
  const [grid, setGrid] = useState<SceneGrid>(scene.grid)
  const [tokens, setTokens] = useState<SceneToken[]>(scene.tokens)
  const [size, setSize] = useState({ width: scene.width, height: scene.height })
  const [imageId, setImageId] = useState<Id | null>(scene.imageId)
  const [fog, setFog] = useState<SceneFog>(scene.fog ?? { enabled: false, revealed: [] })
  const [templates, setTemplates] = useState<SceneTemplate[]>(scene.templates ?? [])
  const [groups, setGroups] = useState<SceneGroup[]>(scene.groups ?? [])
  // Freehand lines and shapes on this map (T-268). Players see them; fog covers them.
  const [drawings, setDrawings] = useState<SceneDrawing[]>(scene.drawings ?? [])
  // Wall doors open and close from the board (T-246). Walls and lights are only read here.
  const [wallDoors, setWallDoors] = useState<SceneWallDoor[]>(scene.wallDoors ?? [])
  // The wall editor (T-247) changes all three lists, so they live here with the rest of the scene.
  const [walls, setWalls] = useState<SceneWall[]>(scene.walls ?? [])
  const [lights, setLights] = useState<SceneLightSource[]>(scene.lights ?? [])
  const [showWalls, setShowWalls] = useState(false)
  const [wallsEditing, setWallsEditing] = useState(false)
  // T-255: the wall editor panel can sit over the doors you are editing, so it can move to the bottom.
  const [flyDown, setFlyDown] = useState(false)
  const hasWallData = !!(walls.length || wallDoors.length || lights.length)
  const wallStored = !!(scene.walls || scene.wallDoors || scene.lights)
  const dirty = useRef(false)
  // The latest unsaved draft, flushed on unmount (e.g. switching Run mode's
  // pane or map inside the 400ms debounce) so the last edit isn't lost.
  const unsaved = useRef<Partial<Scene> | null>(null)
  useEffect(() => {
    if (!dirty.current) return
    const patch = { name, grid, tokens, imageId, width: size.width, height: size.height, fog, templates, drawings, groups, ...(wallStored || hasWallData ? { walls, wallDoors, lights } : {}) }
    unsaved.current = patch
    const t = setTimeout(() => {
      unsaved.current = null
      updateScene(scene.id, patch)
    }, 400)
    return () => clearTimeout(t)
  }, [name, grid, tokens, imageId, size, fog, templates, drawings, groups, wallDoors, walls, lights, scene.id])
  useEffect(
    () => () => {
      if (unsaved.current) updateScene(scene.id, unsaved.current)
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  )
  // While this editor is open it keeps the live map in sync (not the keeper).
  useRegisterSceneEditor(scene.id)
  const touch = () => {
    dirty.current = true
  }

  const [selectedToken, setSelectedToken] = useState<string | null>(null)
  const [addTokenOpen, setAddTokenOpen] = useState(false)
  const tokenImageRef = useRef<HTMLInputElement>(null)
  const [preview, setPreview] = useState(false)
  // No NPC warning while the DM previews the map as a player (T-100).
  useEffect(() => {
    setRevealPreview(preview)
    return () => setRevealPreview(false)
  }, [preview])
  // Shared combat store (tracker/Run panel/board all stay in sync).
  const combat = useCombat()
  const confirmReveal = useConfirmReveal()
  // Spell areas players dropped — shown read-only on the DM board so the DM sees
  // what they conjured (the DM's own templates live in `templates`).
  const playerTemplates = usePlayerTemplates(scene.campaignId)
  // Automatic fog (T-248): what the party sees now, following a token the DM is dragging
  // (at most ten times a second). Seen cells join the fog and stay.
  const [dragCell, setDragCell] = useState<{ id: string; col: number; row: number } | null>(null)
  const dragNext = useRef<{ id: string; col: number; row: number } | null>(null)
  const dragTimer = useRef<number | undefined>(undefined)
  useEffect(() => () => window.clearTimeout(dragTimer.current), [])
  function dragSight(at: { id: string; col: number; row: number } | null) {
    if (!autoFogOn(fog) && !grid.lighting) return
    dragNext.current = at
    if (!at) {
      window.clearTimeout(dragTimer.current)
      dragTimer.current = undefined
      setDragCell(null)
      return
    }
    if (dragTimer.current !== undefined) return
    dragTimer.current = window.setTimeout(() => {
      dragTimer.current = undefined
      const next = dragNext.current
      setDragCell((was) => (was && next && was.id === next.id && was.col === next.col && was.row === next.row ? was : next))
    }, 100)
  }
  // The tokens with their senses read from stat blocks and characters (T-249).
  const sensed = useSensedTokens(scene.campaignId, tokens)
  const sightDraft = { sceneId: scene.id, name, grid, width: size.width, height: size.height, imageId, tokens: sensed, fog, templates, drawings, wallDoors, walls, lights, drag: dragCell }
  const sight = useMemo(
    () => draftSight(sightDraft),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [sensed, walls, wallDoors, lights, grid, size, dragCell, autoFogOn(fog)],
  )
  // Only on a change of sight or pause: painting over a seen cell holds until something moves.
  useEffect(() => {
    const next = addSeen(fog, sight)
    if (next === fog) return
    touch()
    setFog(next)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sight, fog.paused])
  const live = useDmLiveScene(
    { ...campaign, reduceEffects },
    { ...sightDraft, combat: combat.state },
    (moves) => {
      touch()
      setTokens((ts) => ts.map((t) => {
        const m = moves.find((x) => x.id === t.id)
        return m ? { ...t, col: m.col, row: m.row } : t
      }))
    },
    arrival,
  )
  // Pings and colored cursors: shared with players over a private Broadcast
  // channel; in the demo and offline they only animate locally (T-102).
  const { user: pingUser, profile: pingProfile } = useAuth()
  const pings = usePings({
    campaignId: live.available ? campaign.id : null,
    sceneId: scene.id,
    userId: pingUser?.id,
    name: pingProfile?.display_name || 'DM',
    savedColor: live.members.find((m) => m.userId === pingUser?.id)?.color,
    isDm: true,
  })
  const [aligning, setAligning] = useState(false)
  // Fog of war: paint tool (null = not in fog mode). Painting a stroke commits a
  // set of revealed/hidden cells; the whole fog state syncs like the tokens.
  const [fogTool, setFogTool] = useState<'reveal' | 'hide' | null>(null)
  const [fogBrush, setFogBrush] = useState(0) // brush radius in cells (0 = 1×1)
  const FOG_BRUSH_MAX = 6
  function paintFog(keys: string[], reveal: boolean) {
    touch()
    setFog((f) => {
      const s = new Set(f.revealed)
      keys.forEach((k) => (reveal ? s.add(k) : s.delete(k)))
      return { ...f, revealed: [...s] }
    })
  }
  function enterFog() {
    touch()
    setAligning(false)
    setPreview(false)
    setMeasuring(false)
    setTemplatesOpen(false)
    setTemplateShape(null)
    setFog((f) => ({ ...f, enabled: true }))
    setFogTool('reveal')
    setDrawOn(false)
  }
  function exitFog() {
    setFogTool(null)
  }
  function disableFog() {
    touch()
    setFogTool(null)
    setFog((f) => ({ ...f, enabled: false }))
  }
  function revealAllFog() {
    touch()
    setFog((f) => ({ ...f, revealed: boardCellKeys(grid, size.width, size.height) }))
  }
  function coverAllFog() {
    touch()
    // With automatic fog this forgets the explored area; what the party sees now stays.
    setFog((f) => addSeen({ ...f, revealed: [] }, sight))
  }
  function setAutoFog(on: boolean) {
    touch()
    setFog(({ auto: _a, paused: _p, ...f }) => (on ? { ...f, auto: true } : f))
  }
  function toggleAutoPause() {
    touch()
    setFog(({ paused, ...f }) => (paused ? f : { ...f, paused: true }))
  }

  // Drawing (T-268). `drawOn` is the tool being on; the pick is remembered between uses.
  const [drawOn, setDrawOn] = useState(false)
  const [drawPick, setDrawPick] = useState<DrawTool>({ tool: 'pen', color: DRAW_COLORS[0].value, width: DRAW_WIDTHS[0].value })
  function addDrawing(d: SceneDrawing) {
    touch()
    setDrawings((all) => [...all, d])
  }
  function eraseDrawings(ids: string[]) {
    touch()
    setDrawings((all) => all.filter((d) => !ids.includes(d.id)))
  }
  function undoDrawing() {
    touch()
    setDrawings((all) => all.slice(0, -1))
  }
  async function clearDrawings() {
    const ok = await confirm({ title: 'Clear all drawings?', message: 'This removes every drawing on this map. Other floors keep theirs.', confirmLabel: 'Clear all', danger: true })
    if (!ok) return
    touch()
    setDrawings([])
  }
  function toggleDraw() {
    if (drawOn) return setDrawOn(false)
    setAligning(false)
    setPreview(false)
    setFogTool(null)
    setDrawOn(false)
    setMeasuring(false)
    setTemplatesOpen(false)
    setTemplateShape(null)
    setWallsEditing(false)
    lightTool.setActive(false)
    setSelectedToken(null)
    setDrawOn(true)
  }

  // Measurement & area templates. The ruler (measuring) is an ephemeral DM tool;
  // placed templates persist on the scene and sync to players like fog.
  const [measuring, setMeasuring] = useState(false)
  const [templatesOpen, setTemplatesOpen] = useState(false)
  const [templateShape, setTemplateShape] = useState<TemplateShape | null>(null)
  const [templateSizeFt, setTemplateSizeFt] = useState(20)
  const [templateColor, setTemplateColor] = useState(TEMPLATE_COLORS[0])
  const [templateWidthFt, setTemplateWidthFt] = useState<number | undefined>(undefined)
  const [templateLabel, setTemplateLabel] = useState('')
  const templateTool =
    templatesOpen && templateShape
      ? { shape: templateShape, sizeFt: templateSizeFt, color: templateColor, widthFt: templateWidthFt, label: templateLabel.trim() || undefined }
      : null
  // Only one board tool at a time.
  function toggleMeasure() {
    setMeasuring((m) => {
      if (m) return false
      setAligning(false)
      setPreview(false)
      setFogTool(null)
      setDrawOn(false)
      setTemplatesOpen(false)
      setTemplateShape(null)
      return true
    })
  }
  function toggleTemplates() {
    setTemplatesOpen((o) => {
      if (o) {
        setTemplateShape(null)
        return false
      }
      setAligning(false)
      setPreview(false)
      setFogTool(null)
      setDrawOn(false)
      setMeasuring(false)
      return true
    })
  }
  function armTemplate(shape: TemplateShape) {
    setTemplateWidthFt(undefined)
    setTemplateLabel('')
    setTemplateShape((s) => (s === shape ? null : shape))
  }
  /** Arm a preset or a spell: its shape, size and width (a label comes from the spell). */
  function armPreset(p: { shape: TemplateShape; sizeFt: number; widthFt?: number }, label?: string) {
    setTemplateShape(p.shape)
    setTemplateSizeFt(p.sizeFt)
    setTemplateWidthFt(p.widthFt)
    setTemplateLabel(label ?? '')
  }
  function pickSpellName(name: string) {
    setTemplateLabel(name)
    const known = COMMON_SPELLS.find((x) => x.name.toLowerCase() === name.trim().toLowerCase())
    if (known) armPreset(known, known.name)
  }
  function placeTemplate(t: { shape: TemplateShape; col: number; row: number; sizeFt: number; dir?: number; color: string; widthFt?: number; label?: string }) {
    touch()
    setTemplates((ts) => [...ts, { ...t, id: crypto.randomUUID() }])
  }
  function removeTemplate(id: string) {
    touch()
    setTemplates((ts) => ts.filter((t) => t.id !== id))
  }
  function clearTemplates() {
    touch()
    setTemplates([])
  }
  // Align options: how many squares the box spans across, and whether to snap
  // the result to the grid lines drawn on the map image.
  const [alignSquares, setAlignSquares] = useState(1)
  const [snapToLines, setSnapToLines] = useState(true)
  const [alignNote, setAlignNote] = useState<{ ok: boolean; text: string } | null>(null)
  const [aligningBusy, setAligningBusy] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [uploadError, setUploadError] = useState<string | null>(null)
  const [peek, setPeek] = useState<{ kind: PeekKind; id: Id } | null>(null)

  // Full screen (see useFullscreen); Esc closes the stat-block peek first.
  const peekOpen = useRef(false)
  peekOpen.current = peek != null
  // In full screen, Esc closes the inspector drawer before it leaves full screen.
  const drawerOpenRef = useRef(false)
  // An installed app on a phone has no browser bars, so the studio starts in full screen (Exit still works).
  const fs = useCarriedFullScreen(
    fullScreen,
    scene.id,
    () => peekOpen.current || drawerOpenRef.current,
    studio && isStandalone() && typeof window !== 'undefined' && !!window.matchMedia?.(PHONE_QUERY).matches,
  )
  const runDocked = !!runKit?.docked
  const expanded = fs.expanded || (!!runKit && !runDocked)
  const enterFullscreen = fs.enter
  const exitFullscreen = runKit && !runDocked ? runKit.onBack : fs.exit
  const [panelOpen, setPanelOpen] = useKeptState(panels, 'panelOpen', !compact)
  // Full screen only: session notes beside the map.
  const [notesOpen, setNotesOpen] = useKeptState(panels, 'notesOpen', () => !(typeof window !== 'undefined' && window.matchMedia?.(PHONE_QUERY).matches))
  // Studio layout state: inspector (docked, floating, or an on-demand drawer
  // in full screen and on a phone), its tab, the token filter and the hint chip.
  const isPhone = useIsPhone()
  const isLand = useIsPhoneLandscape()
  const [dockOpen, setDockOpen] = useKeptState(panels, 'dockOpen', !compact)
  const [drawerOpen, setDrawerOpen] = useKeptState(panels, 'drawerOpen', false)
  const [inspFloat, setInspFloat] = useKeptState(panels, 'inspFloat', false)
  const [inspTab, setInspTab] = useKeptState<string>(panels, 'inspTab', runKit?.tabs[0]?.id ?? 'tokens')
  // Docked Run mode folds Tokens, Grid and Map into one Scene tab with sub-tabs.
  const [sceneSub, setSceneSub] = useKeptState<'tokens' | 'grid' | 'map'>(panels, 'sceneSub', 'tokens')
  const [playOpen, setPlayOpen] = useState(false)
  // Pans the board to these tokens when a combatant is picked outside the board (Run mode's list).
  const [focus, setFocus] = useState<{ ids: string[]; seq: number }>({ ids: [], seq: 0 })
  const [tokenFilter, setTokenFilter] = useState('')
  const [kindFilter, setKindFilter] = useState<KindFilter>('all')
  // Which inspector sections are folded: a per-browser preference, not part of the scene.
  const [folded, setFolded] = useState<TokenKind[]>(() => {
    try { return JSON.parse(localStorage.getItem('codex.bm.foldedKinds') ?? '[]') as TokenKind[] } catch { return [] }
  })
  function toggleFolded(k: TokenKind) {
    setFolded((f) => {
      const next = f.includes(k) ? f.filter((x) => x !== k) : [...f, k]
      try { localStorage.setItem('codex.bm.foldedKinds', JSON.stringify(next)) } catch { /* ignore */ }
      return next
    })
  }
  // Add from NPC files the new token as an Enemy (default) or an NPC.
  const [npcAddKind, setNpcAddKind] = useState<'enemy' | 'npc'>('enemy')
  // Movement range ring (T-103): per-browser preferences, not part of the scene.
  const [rangeOn, setRangeOn] = useState(() => {
    try { return localStorage.getItem('codex.bm.rangeRing') !== '0' } catch { return true }
  })
  const [rangeRule, setRangeRule] = useState<RingDiagonals>(() => {
    try { return localStorage.getItem('codex.bm.rangeRule') === '5-10-5' ? '5-10-5' : 'standard' } catch { return 'standard' }
  })
  function toggleRange() {
    setRangeOn((on) => {
      try { localStorage.setItem('codex.bm.rangeRing', on ? '0' : '1') } catch { /* ignore */ }
      return !on
    })
  }
  function pickRangeRule(r: RingDiagonals) {
    setRangeRule(r)
    try { localStorage.setItem('codex.bm.rangeRule', r) } catch { /* ignore */ }
  }
  const [hintOn, setHintOn] = useState(true)
  const narrowDock = useMediaQuery('(max-width: 1050px)')
  const asDrawer = expanded || isPhone || (runDocked && narrowDock)
  const inspVisible = asDrawer ? drawerOpen : dockOpen
  drawerOpenRef.current = studio && asDrawer && drawerOpen
  const iw = useInspectorWindow()
  function toggleInspector() {
    if (iw.win) {
      // The inspector is in its own window: this brings it back to the page.
      iw.close()
      setDockOpen(true)
    } else if (asDrawer) {
      // On a phone the notes and the inspector share the right edge, so only one is open.
      if (isPhone && !drawerOpen) setNotesOpen(false)
      setDrawerOpen((o) => !o)
    } else setDockOpen((o) => !o)
  }
  // D: show the Dice tab of the panel (opens the panel first when it is closed).
  function openDice() {
    if (!runKit?.diceTabId) return
    setInspTab(runKit.diceTabId)
    if (iw.win) return
    if (asDrawer) {
      if (isPhone) setNotesOpen(false)
      setDrawerOpen(true)
    } else setDockOpen(true)
  }
  // The zoom, Fit and Ping bar moves clear of a floating panel or the drawer (shared hook, lib/usePanelPlacement.ts).
  const mapElRef = useRef<HTMLDivElement>(null)
  useMapClearRight(mapElRef, !iw.win && (asDrawer || inspFloat) && inspVisible)
  function toggleNotes() {
    if (isPhone && !notesOpen) setDrawerOpen(false)
    setNotesOpen((o) => !o)
  }
  // A phone in full screen: the layout CSS hides the demo banner (see "Phone full screen" in styles.css).
  const phoneFull = studio && expanded && isPhone
  useEffect(() => {
    if (!phoneFull) return
    document.documentElement.dataset.bmFs = '1'
    return () => {
      delete document.documentElement.dataset.bmFs
    }
  }, [phoneFull])
  // Portrait phone in full screen: suggest turning the phone, once per device.
  // iPhone Safari cannot hide its own toolbar; the installed app can. Suggest it once.
  const [installHint, setInstallHint] = useState(false)
  useEffect(() => {
    if (!phoneFull || isStandalone() || !isIphoneSafari()) return
    let seen = false
    try {
      seen = localStorage.getItem(INSTALL_HINT_KEY) === '1'
    } catch {
      /* storage blocked: show it each time */
    }
    if (seen) return
    try {
      localStorage.setItem(INSTALL_HINT_KEY, '1')
    } catch {
      /* ignore */
    }
    setInstallHint(true)
  }, [phoneFull])
  const [rotateHint, setRotateHint] = useState(false)
  useEffect(() => {
    if (!phoneFull || isLand) {
      setRotateHint(false)
      return
    }
    let seen = false
    try {
      seen = localStorage.getItem(ROTATE_HINT_KEY) === '1'
    } catch {
      /* storage blocked: show it each time */
    }
    if (seen) return
    try {
      localStorage.setItem(ROTATE_HINT_KEY, '1')
    } catch {
      /* ignore */
    }
    setRotateHint(true)
    const t = setTimeout(() => setRotateHint(false), 9000)
    return () => clearTimeout(t)
  }, [phoneFull, isLand])
  useEffect(() => {
    if (!studio) return
    const t = setTimeout(() => setHintOn(false), 12000)
    return () => clearTimeout(t)
  }, [studio])
  useEffect(() => {
    if (selectedToken) setHintOn(false)
  }, [selectedToken])

  const npcs = useLiveQuery(() => db.npcs.where('campaignId').equals(scene.campaignId).sortBy('name'), [scene.campaignId])
  const characters = useLiveQuery(() => db.characters.toArray(), [])
  const world = useLiveQuery(
    async () => ({
      npcs: await db.npcs.where('campaignId').equals(scene.campaignId).toArray(),
      locations: await db.locations.where('campaignId').equals(scene.campaignId).toArray(),
      items: await db.items.where('campaignId').equals(scene.campaignId).toArray(),
      notes: await db.notes.where('campaignId').equals(scene.campaignId).toArray(),
    }),
    [scene.campaignId],
  )
  const mapImage = useLiveQuery(() => (imageId ? db.images.get(imageId) : undefined), [imageId])
  // Another device pulled this map's record without the base64 (it lives in
  // Storage). Fetch the binary once and cache it back into Dexie, so the board,
  // grid detection, and offline all read `dataUrl` uniformly from then on.
  const hydrating = useRef<string | null>(null)
  useEffect(() => {
    if (!mapImage || mapImage.dataUrl || !mapImage.storagePath) return
    if (hydrating.current === mapImage.id) return
    hydrating.current = mapImage.id
    downloadMapDataUrl(mapImage.storagePath)
      .then((dataUrl) => {
        // Local-only cache: write straight to Dexie WITHOUT enqueuing a sync and
        // WITHOUT bumping updatedAt, so this doesn't echo back to other devices
        // (which would ping-pong the base64 strip forever).
        if (dataUrl) return db.images.update(mapImage.id, { dataUrl })
      })
      .finally(() => {
        if (hydrating.current === mapImage.id) hydrating.current = null
      })
  }, [mapImage?.id, mapImage?.dataUrl, mapImage?.storagePath])

  function patchToken(id: string, patch: Partial<SceneToken>) {
    touch()
    setTokens((ts) => ts.map((t) => (t.id === id ? { ...t, ...patch } : t)))
  }

  // ---- Undo and redo (T-99) ---------------------------------------------------
  // One stack for token delete, add, move and resize. Each entry carries its own undo
  // and redo steps. Entries read the latest tokens, groups and combat through
  // `liveRef` and `getCombat`, so later edits to other tokens survive an undo.
  const liveRef = useRef({ tokens, groups })
  liveRef.current = { tokens, groups }
  const undoStack = useRef<HistoryEntry[]>([])
  const redoStack = useRef<HistoryEntry[]>([])
  const [historyDepth, setHistoryDepth] = useState({ undo: 0, redo: 0 })
  const syncDepth = () => setHistoryDepth({ undo: undoStack.current.length, redo: redoStack.current.length })
  function pushHistory(entry: HistoryEntry) {
    undoStack.current = [...undoStack.current.slice(-(HISTORY_LIMIT - 1)), entry]
    redoStack.current = []
    syncDepth()
  }
  function clearHistory() {
    undoStack.current = []
    redoStack.current = []
    syncDepth()
  }
  // Applies a step that changes tokens, groups and combat together.
  function applyHistoryState(fn: (s: GroupState) => GroupState) {
    const s = fn({ tokens: liveRef.current.tokens, groups: liveRef.current.groups, combat: getCombat() })
    touch()
    liveRef.current = { tokens: s.tokens, groups: s.groups }
    setTokens(s.tokens)
    setGroups(s.groups)
    combat.setState(s.combat)
  }
  // Deleting a token also removes its combatant. Returns the entry steps for undo and redo.
  function deleteStep(id: string, onRecord: (e: HistoryEntry) => void) {
    const res = deleteToken({ tokens: liveRef.current.tokens, groups: liveRef.current.groups, combat: getCombat() }, id)
    if (!res) return
    const rec = res.record
    applyHistoryState(() => res.next)
    setSelectedToken((s) => (s === id ? null : s))
    onRecord({
      undo: () => {
        applyHistoryState((s) => restoreToken(s, rec))
        setSelectedToken(rec.token.id)
      },
      redo: () => {
        const again = deleteToken({ tokens: liveRef.current.tokens, groups: liveRef.current.groups, combat: getCombat() }, id)
        if (!again) return
        applyHistoryState(() => again.next)
        setSelectedToken((s) => (s === id ? null : s))
      },
    })
  }
  // Floors (T-274): the token leaves this floor and appears on the other at the same grid cell (or the nearest free one).
  const floors = floorsOf(scene, scenes ?? [])
  const otherFloors = floors.filter((f) => f.id !== scene.id)
  function sendToFloor(t: SceneToken, targetId: string) {
    const target = scenes?.find((s) => s.id === targetId)
    if (!target) return
    void updateScene(target.id, { tokens: placeOnFloor(target, t) })
    touch()
    setTokens((ts) => ts.filter((x) => x.id !== t.id))
    setSelectedToken(null)
  }
  function removeToken(id: string) {
    deleteStep(id, pushHistory)
  }
  function moveToken(id: string, patch: Pick<SceneToken, 'col' | 'row'> | Pick<SceneToken, 'size'>) {
    const cur = liveRef.current.tokens.find((t) => t.id === id)
    if (!cur) return
    const before = Object.fromEntries(Object.keys(patch).map((k) => [k, cur[k as keyof SceneToken]])) as Partial<SceneToken>
    patchToken(id, patch)
    pushHistory({
      undo: () => patchToken(id, before),
      redo: () => patchToken(id, patch),
    })
  }
  // Move or turn a placed area (T-137). The DM changes any: their own through the scene,
  // a player's through the owner write. Undo and redo put the old and new position back.
  function changeTemplate(id: string, patch: { col: number; row: number; dir?: number }) {
    const own = templates.find((t) => t.id === id)
    const theirs = own ? undefined : playerTemplates.templates.find((t) => t.id === id)
    const cur = own ?? theirs
    if (!cur) return
    const before = { col: cur.col, row: cur.row, dir: cur.dir }
    const apply = (to: { col: number; row: number; dir?: number }) => {
      if (own) {
        touch()
        setTemplates((ts) => ts.map((t) => (t.id === id ? { ...t, ...to } : t)))
      } else {
        playerTemplates.setTemplates((ts) => ts.map((t) => (t.id === id ? { ...t, ...to } : t)))
        dmMovePlayerTemplate(id, to).catch(() => playerTemplates.refresh())
      }
    }
    apply(patch)
    pushHistory({ undo: () => apply(before), redo: () => apply(patch) })
  }
  // Remove one area from the board (T-137 follow-up). The DM's own go through the scene; a player's
  // through the owner delete. Undo puts it back in the same place, owner included.
  function removeTemplateOnBoard(id: string) {
    const index = templates.findIndex((t) => t.id === id)
    if (index >= 0) {
      const tpl = templates[index]
      touch()
      setTemplates((ts) => ts.filter((t) => t.id !== id))
      pushHistory({
        undo: () => {
          touch()
          setTemplates((ts) => (ts.some((t) => t.id === id) ? ts : [...ts.slice(0, index), tpl, ...ts.slice(index)]))
        },
        redo: () => {
          touch()
          setTemplates((ts) => ts.filter((t) => t.id !== id))
        },
      })
      return
    }
    const theirs = playerTemplates.templates.find((t) => t.id === id)
    if (!theirs) return
    const drop = () => {
      playerTemplates.setTemplates((ts) => ts.filter((t) => t.id !== id))
      dmRemovePlayerTemplate(id).catch(() => playerTemplates.refresh())
    }
    drop()
    pushHistory({
      undo: () => {
        playerTemplates.setTemplates((ts) => (ts.some((t) => t.id === id) ? ts : [...ts, theirs]))
        dmRestorePlayerTemplate(scene.campaignId, theirs).catch(() => playerTemplates.refresh())
      },
      redo: drop,
    })
  }
  function addTokenEntry(token: SceneToken) {
    touch()
    setTokens((ts) => [...ts, token])
    setSelectedToken(token.id)
    pushHistory({
      undo: () => {
        setTokens((ts) => ts.filter((t) => t.id !== token.id))
        setSelectedToken((s) => (s === token.id ? null : s))
        touch()
      },
      redo: () => {
        setTokens((ts) => (ts.some((t) => t.id === token.id) ? ts : [...ts, token]))
        setSelectedToken(token.id)
        touch()
      },
    })
  }
  function undo() {
    const e = undoStack.current[undoStack.current.length - 1]
    if (!e) return
    undoStack.current = undoStack.current.slice(0, -1)
    redoStack.current = [...redoStack.current, e]
    e.undo()
    syncDepth()
  }
  function redo() {
    const e = redoStack.current[redoStack.current.length - 1]
    if (!e) return
    redoStack.current = redoStack.current.slice(0, -1)
    undoStack.current = [...undoStack.current, e]
    e.redo()
    syncDepth()
  }
  // A new map starts with a clean history.
  useEffect(() => {
    clearHistory()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scene.id])
  const historyActions = useRef({ undo, redo, enabled: !preview })
  // While drawing, Ctrl+Z takes back the newest drawing, not the last token change.
  historyActions.current = { undo: drawOn ? undoDrawing : undo, redo: drawOn ? () => {} : redo, enabled: !preview && !wallsEditing }
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || e.altKey) return
      const k = e.key.toLowerCase()
      const isUndo = k === 'z' && !e.shiftKey
      const isRedo = (k === 'z' && e.shiftKey) || (k === 'y' && e.ctrlKey && !e.metaKey)
      if (!isUndo && !isRedo) return
      // Inside a text field the browser's own undo applies.
      const el = e.target as HTMLElement | null
      if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable)) return
      if (!historyActions.current.enabled) return
      e.preventDefault()
      if (isUndo) historyActions.current.undo()
      else historyActions.current.redo()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  // Combat link: a token can represent a combatant in the DM's tracker so the
  // board shows its HP/conditions and highlights it on its turn.
  async function addTokenToCombat(t: SceneToken) {
    const npc = t.npcId ? await db.npcs.get(t.npcId) : undefined
    const base = npc ? combatantFromNpc(npc) : makeCombatant({ name: t.label || 'Combatant' })
    // A hidden token's combatant stays hidden from players, so adding it needs no warning.
    const c = t.hidden ? { ...base, hiddenFromPlayers: true } : base
    if ((await combat.addCombatants([c])) !== 'added') return
    patchToken(t.id, { combatantId: c.id })
  }
  function removeTokenFromCombat(t: SceneToken) {
    if (t.combatantId) combat.removeCombatant(t.combatantId)
    patchToken(t.id, { combatantId: null })
  }
  // The overlay drawn on tokens. In player preview, filter it as players see it.
  const combatByToken = useMemo(() => {
    const st = combat.state
    // Every member of a group pulses on the group's turn.
    const acting = activeIds(st)
    const map: Record<string, TokenCombat> = {}
    for (const t of tokens) {
      if (!t.combatantId) continue
      const c = st.combatants.find((x) => x.id === t.combatantId)
      if (c) map[t.id] = tokenCombat(t, c, acting.has(c.id) ? c.id : null, preview)
    }
    return map
  }, [tokens, combat.state, preview])
  function addToken(input: Pick<SceneToken, 'label'> & Partial<SceneToken>) {
    const tokenSize = input.size ?? 1
    // Drop new tokens at the middle of the current view, nudged so a batch of
    // adds doesn't stack exactly on top of each other.
    const c = centerRef.current
    const cell = snapCenterToCell(grid, c.x, c.y, tokenSize)
    let { col, row } = cell
    const overlaps = (t: SceneToken) =>
      col < t.col + t.size && t.col < col + tokenSize && row < t.row + t.size && t.row < row + tokenSize
    for (let i = 0; i < 50 && tokens.some(overlaps); i++) col += 1
    const token: SceneToken = {
      id: newId(),
      color: TOKEN_COLORS[tokens.length % TOKEN_COLORS.length],
      size: tokenSize,
      col,
      row,
      ...input,
    }
    addTokenEntry(token)
  }

  function addNpcToken(npcId: string) {
    const npc = npcs?.find((n) => n.id === npcId)
    if (!npc) return
    const count = tokens.filter((t) => t.npcId === npc.id).length
    addToken({
      label: count > 0 ? `${npc.name} ${count + 1}` : npc.name,
      npcId: npc.id,
      // No image is copied here: the board reads the NPC's image live (T-131).
      // Stamped on the token so players' boards (which have no NPC data)
      // show the same icon.
      tokenIcon: npcTokenIcon(npc),
      size: sizeFromStatBlock(npc.statBlockData?.size),
      kind: npcAddKind,
    })
  }

  // Create a token straight from an uploaded image (one step, vs. add-then-edit).
  async function addTokenFromImage(files: FileList | null) {
    const file = files?.[0]
    if (!file) return
    try {
      const processed = await processImageFile(file)
      const img = await createImage(scene.campaignId, {
        name: file.name,
        mime: processed.mime,
        dataUrl: processed.dataUrl,
        width: processed.width,
        height: processed.height,
        bytes: processed.bytes,
      })
      const label = file.name.replace(/\.[^.]+$/, '').slice(0, 24) || `Token ${tokens.length + 1}`
      addToken({ label, imageId: img.id })
    } catch {
      /* not an image / decode failure — ignore */
    } finally {
      setAddTokenOpen(false)
      if (tokenImageRef.current) tokenImageRef.current.value = ''
    }
  }

  /** Walls, doors and lights are drawn for one picture, so a new or removed picture takes them away. */
  function clearWallData() {
    setWalls([])
    setWallDoors([])
    setLights([])
    setWallsEditing(false)
  }

  async function uploadMap(file: File | undefined) {
    if (!file) return
    if (imageId && hasWallData) {
      const ok = await confirm({
        title: 'Replace map image?',
        message: 'This map\'s walls, doors and lights were made for the old picture, so they will be cleared.',
        confirmLabel: 'Replace',
        danger: true,
      })
      if (!ok) {
        if (fileRef.current) fileRef.current.value = ''
        return
      }
    }
    setUploading(true)
    setUploadError(null)
    try {
      const processed = await processImageFile(file, MAP_MAX_DIM)
      // Creates the local image and uploads the binary to Storage (best effort).
      const img = await importMapImage(scene.campaignId, {
        name: file.name,
        mime: processed.mime,
        dataUrl: processed.dataUrl,
        width: processed.width,
        height: processed.height,
        bytes: processed.bytes,
      })
      const old = imageId
      const oldImg = old ? await db.images.get(old) : undefined
      touch()
      setImageId(img.id)
      if (old) clearWallData()
      setSize({ width: processed.width, height: processed.height })
      // A new map almost always has a different grid; start from a sensible default.
      setGrid((g) => ({ ...defaultGrid(processed.width), color: g.color, show: g.show }))
      if (old) await deleteImage(old)
      if (oldImg?.storagePath) await deleteMapImage(oldImg.storagePath)
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Could not load that image.')
    } finally {
      setUploading(false)
      if (fileRef.current) fileRef.current.value = ''
    }
  }

  async function removeMap() {
    if (!imageId) return
    const ok = await confirm({
      title: 'Remove map image?',
      message: hasWallData
        ? 'The grid and tokens stay; the board becomes a blank grid. Its walls, doors and lights were made for this picture, so they are cleared too.'
        : 'The grid and tokens stay; the board becomes a blank grid.',
      confirmLabel: 'Remove',
      danger: true,
    })
    if (!ok) return
    const old = imageId
    const oldImg = await db.images.get(old)
    touch()
    setImageId(null)
    clearWallData()
    setSize({ width: grid.cellPx * 30, height: grid.cellPx * 20 })
    await deleteImage(old)
    if (oldImg?.storagePath) await deleteMapImage(oldImg.storagePath)
  }

  function setGridField(patch: Partial<SceneGrid>) {
    touch()
    const next = { ...grid, ...patch }
    next.cellPx = Math.max(8, next.cellPx)
    next.offsetX = round2(normalizeOffset(next.offsetX, next.cellPx))
    next.offsetY = round2(normalizeOffset(next.offsetY, next.cellPx))
    // A blank board is sized in squares, so it grows/shrinks with the square size.
    if (!imageId && next.cellPx !== grid.cellPx) {
      setSize({
        width: Math.round(size.width / grid.cellPx) * next.cellPx,
        height: Math.round(size.height / grid.cellPx) * next.cellPx,
      })
    }
    setGrid(next)
  }

  async function applyAlign(box: { x1: number; y1: number; x2: number; y2: number }) {
    const drawn = gridFromBox(grid, box.x1, box.y1, box.x2, box.y2, alignSquares)
    if (!drawn) return
    let next = drawn
    let note: { ok: boolean; text: string }
    if (snapToLines && mapImage) {
      setAligningBusy(true)
      try {
        const found = await detectGrid(mapImage.dataUrl, drawn.cellPx)
        if (found) {
          next = { ...drawn, cellPx: found.cellPx, offsetX: found.offsetX, offsetY: found.offsetY }
          note = { ok: true, text: `Snapped to the map's grid lines: ${found.cellPx}px squares.` }
        } else {
          note = {
            ok: false,
            text: "Couldn't find drawn grid lines on this map, so your box was used as drawn. For more accuracy, box several squares and set the count.",
          }
        }
      } catch {
        note = { ok: false, text: 'Could not analyze the map image; your box was used as drawn.' }
      } finally {
        setAligningBusy(false)
      }
    } else {
      note = { ok: true, text: `Grid set from your box: ${drawn.cellPx}px squares.` }
    }
    touch()
    setGrid(next)
    setAlignNote(note)
    setAligning(false)
  }

  // Blank boards are sized in cells, so they follow the cell size.
  const cols = Math.round(size.width / grid.cellPx)
  const rows = Math.round(size.height / grid.cellPx)
  function setBlankSize(c: number, r: number) {
    touch()
    setSize({ width: Math.max(1, c) * grid.cellPx, height: Math.max(1, r) * grid.cellPx })
  }

  const current = tokens.find((t) => t.id === selectedToken) ?? null

  function openToken(t: SceneToken) {
    if (t.kind === 'door' && onOpenDoor) { onOpenDoor(t); return }
    if (t.npcId) setPeek({ kind: 'npc', id: t.npcId })
  }
  function peekByName(target: string) {
    if (!world) return
    const lc = target.trim().toLowerCase()
    const hit =
      world.npcs.find((x) => x.name.toLowerCase() === lc) ? { kind: 'npc' as const, list: world.npcs } :
      world.locations.find((x) => x.name.toLowerCase() === lc) ? { kind: 'location' as const, list: world.locations } :
      world.items.find((x) => x.name.toLowerCase() === lc) ? { kind: 'item' as const, list: world.items } :
      null
    if (hit) {
      const e = (hit.list as { id: Id; name: string }[]).find((x) => x.name.toLowerCase() === lc)!
      setPeek({ kind: hit.kind, id: e.id })
      return
    }
    const note = world.notes.find((x) => x.title.toLowerCase() === lc)
    if (note) setPeek({ kind: 'note', id: note.id })
  }
  const peekName =
    peek && world
      ? peek.kind === 'note'
        ? world.notes.find((x) => x.id === peek.id)?.title
        : (world[`${peek.kind}s` as 'npcs' | 'locations' | 'items'] as { id: Id; name: string }[]).find((x) => x.id === peek.id)?.name
      : undefined

  // Less-used toolbar actions; inline normally, in a "More" menu when tight.
  const tight = compact && !expanded
  const moreRef = useRef<HTMLDetailsElement>(null)
  const secondary = (
    <>
          <button
            className="btn ghost small"
            onClick={() => setPanelOpen((o) => !o)}
            title={panelOpen ? 'Hide the grid & token panel for a bigger board' : 'Show the grid & token panel'}
          >
            <Icon name={panelOpen ? 'chevron-right' : 'chevron-left'} size={14} /> {panelOpen ? 'Hide panel' : 'Show panel'}
          </button>
          <button className="btn small" disabled={uploading} onClick={() => fileRef.current?.click()}>
            <Icon name="upload" size={14} /> {uploading ? 'Processing…' : imageId ? 'Replace map' : 'Upload map'}
          </button>
          {imageId && (
            <button className="btn ghost small" onClick={removeMap}>Remove map</button>
          )}
          <button
            className="btn danger small"
            onClick={async () => {
              const ok = await confirm({
                title: 'Delete battle map?',
                message: (
                  <>
                    Delete <strong>{scene.name}</strong> and its map image? This can't be undone.
                  </>
                ),
                confirmLabel: 'Delete',
                danger: true,
              })
              if (ok) {
                dirty.current = false
                unsaved.current = null
                // Players shouldn't keep seeing a map that no longer exists.
                if (live.isShowing) await live.stop()
                await deleteScene(scene.id)
                onDeleted()
              }
            }}
          >
            <Icon name="trash" size={14} color="inherit" /> Delete
          </button>
    </>
  )

  // Tokens as drawn on the board. In player preview, drop hidden tokens and any
  // token standing entirely in fog — exactly what players receive.
  const boardTokens = (
    preview ? playerVisibleTokens(tokens, fog, sight) : tokens
  ).map((t) => {
    // Tokens a player controls wear that player's color.
    const c = live.colorFor(t)
    // The DM's board follows the NPC's current icon (override or keyword
    // pick) so a change on the NPC sheet shows up without re-placing tokens.
    const npc = t.npcId ? npcs?.find((n) => n.id === t.npcId) : undefined
    const icon = npc && !t.tokenIcon ? npcTokenIcon(npc) : t.tokenIcon
    const withIcon = icon && icon !== t.tokenIcon ? { ...t, tokenIcon: icon } : t
    // T-131: an NPC token with no image of its own wears the NPC's image (the player
    // preview follows what players are allowed to see).
    const next = withNpcImage(withIcon, npc, preview)
    return c === t.color ? next : { ...next, color: c }
  })

  // Token art as small previews, never the full-size uploads: a token is at most a few
  // hundred pixels across, and the shared preview cache decodes each image once.
  const portraitIds = [...new Set(boardTokens.map((t) => t.imageId).filter((x): x is string => !!x))].sort()
  const portraits = useLiveQuery(
    async () => {
      const out: Record<string, string> = {}
      await Promise.all(
        portraitIds.map(async (id) => {
          const r = await getThumbnail(id, TOKEN_ART_PX)
          if (r.status === 'ready') out[id] = r.src
        }),
      )
      return out
    },
    [portraitIds.join(',')],
  )

  const gridSection = (
          <section>
            <h4>Grid</h4>
            <label className="battlemap-check">
              <input type="checkbox" checked={grid.show} onChange={(e) => setGridField({ show: e.target.checked })} />
              Show grid
            </label>
            <label className="bm-slider">
              Grid opacity
              <input
                type="range"
                min={10}
                max={100}
                step={5}
                value={Math.round((grid.opacity ?? 0.55) * 100)}
                onChange={(e) => setGridField({ opacity: Number(e.target.value) / 100 })}
                aria-label="Grid opacity"
              />
              <output>{Math.round((grid.opacity ?? 0.55) * 100)}%</output>
            </label>
            <label className="battlemap-check">
              <input type="checkbox" checked={rangeRule === '5-10-5'} onChange={(e) => pickRangeRule(e.target.checked ? '5-10-5' : 'standard')} />
              Range ring: count every second diagonal as 10 ft
            </label>
            <div className="battlemap-fields">
              <label>
                Square size (px)
                <NumberField value={grid.cellPx} min={8} max={1000} step={0.1} decimals={2} onChange={(v) => v != null && setGridField({ cellPx: v })} ariaLabel="Square size in pixels" />
              </label>
              <label>
                Offset X
                <NumberField value={grid.offsetX} min={-1000} max={1000} step={0.5} decimals={2} onChange={(v) => v != null && setGridField({ offsetX: v })} ariaLabel="Grid offset X" />
              </label>
              <label>
                Offset Y
                <NumberField value={grid.offsetY} min={-1000} max={1000} step={0.5} decimals={2} onChange={(v) => v != null && setGridField({ offsetY: v })} ariaLabel="Grid offset Y" />
              </label>
              <label>
                Line color
                <input type="color" value={grid.color} onChange={(e) => setGridField({ color: e.target.value })} />
              </label>
            </div>
            {imageId ? (
              <>
                <button
                  className={`btn small${aligning ? ' primary' : ''}`}
                  style={{ width: '100%' }}
                  disabled={aligningBusy}
                  onClick={() => {
                    setAlignNote(null)
                    setFogTool(null)
                    setDrawOn(false)
                    setAligning((a) => !a)
                  }}
                  title="Draw a box around map squares to match the grid to them"
                >
                  {aligningBusy ? 'Matching…' : aligning ? 'Cancel align' : 'Align grid to map'}
                </button>
                {aligning && (
                  <div className="battlemap-align-opts">
                    <label>
                      Squares across in your box
                      <NumberField value={alignSquares} min={1} max={50} onChange={(v) => v != null && setAlignSquares(v)} ariaLabel="Squares across in the align box" />
                    </label>
                    <label className="battlemap-check" title="Fine-tune your box to the grid lines drawn on the map image">
                      <input type="checkbox" checked={snapToLines} onChange={(e) => setSnapToLines(e.target.checked)} />
                      Snap to the map's grid lines
                    </label>
                    <p className="faint">
                      Tip: boxing several squares (say 5 across) is far more accurate than one.
                    </p>
                  </div>
                )}
                {alignNote && !aligning && (
                  <p className={`battlemap-align-note${alignNote.ok ? '' : ' warn'}`}>{alignNote.text}</p>
                )}
              </>
            ) : (
              <div className="battlemap-fields">
                <label>
                  Columns
                  <NumberField value={cols} min={1} max={200} onChange={(v) => v != null && setBlankSize(v, rows)} ariaLabel="Columns" />
                </label>
                <label>
                  Rows
                  <NumberField value={rows} min={1} max={200} onChange={(v) => v != null && setBlankSize(cols, v)} ariaLabel="Rows" />
                </label>
              </div>
            )}
          </section>
  )

  const kindOf0 = (t: SceneToken): TokenKind => resolveKind(t, combatantOf(combat.state, t))
  /** Set terrain markers; an empty marker set removes the key so nothing syncs. */
  function patchTerrain(t: SceneToken, patch: Partial<TokenTerrain>) {
    patchToken(t.id, { terrain: cleanTerrain({ ...t.terrain, ...patch }) })
  }
  const tokenEditor = current ? (
    <div className="battlemap-token-edit">
                <label>
                  Label
                  <input className="input" value={current.label} onChange={(e) => patchToken(current.id, { label: e.target.value })} />
                </label>
                <label>
                  Size
                  <select className="select" value={current.size} onChange={(e) => patchToken(current.id, { size: Number(e.target.value) })}>
                    {TOKEN_SIZES.map((s) => (
                      <option key={s.cells} value={s.cells}>{s.label}</option>
                    ))}
                  </select>
                </label>
                {studio && (
                  <label>
                    Type
                    <select
                      className="select"
                      value={normalizeKind(current.kind) ?? ''}
                      onChange={(e) => patchToken(current.id, { kind: (e.target.value || undefined) as TokenKind | undefined })}
                      title="Which inspector list this token appears in"
                    >
                      <option value="">Automatic</option>
                      {TOKEN_KINDS.map((k) => (
                        <option key={k.kind} value={k.kind}>{k.one}</option>
                      ))}
                    </select>
                  </label>
                )}
                {kindOf0(current) === 'door' && (
                  <label>
                    Leads to
                    <select
                      className="select"
                      data-testid="door-link"
                      value={doorLinkState(current, scene.id, (scenes ?? []).map((x) => x.id)) === 'ok' ? current.doorSceneId ?? '' : ''}
                      onChange={(e) => patchToken(current.id, doorLinkPatch(scene.id, e.target.value))}
                      title="The battle map this door opens"
                    >
                      <option value="">{doorLinkState(current, scene.id, (scenes ?? []).map((x) => x.id)) === 'missing' ? 'Not linked (the map it led to is gone)' : 'Not linked'}</option>
                      {(scenes ?? []).filter((s) => s.id !== scene.id).map((s) => (
                        <option key={s.id} value={s.id}>{s.name}</option>
                      ))}
                    </select>
                  </label>
                )}
                {kindOf0(current) === 'door' && doorLinkState(current, scene.id, (scenes ?? []).map((x) => x.id)) === 'missing' && (
                  <p className="faint" role="status" data-testid="door-missing">
                    The map this door led to is gone, so the door is unlinked for now. Pick another map to link it again.
                  </p>
                )}
                {kindOf0(current) === 'door' && onOpenDoor && doorTarget(current, scene.id, (scenes ?? []).map((s) => s.id)) && (
                  <button
                    className="btn small"
                    data-testid="door-open"
                    title="Zoom into the linked map"
                    onClick={() => onOpenDoor(current)}
                  >
                    Open map
                  </button>
                )}
                {studio && kindOf0(current) === 'prop' && (
                  <div className="bm-terrain" data-testid="bm-terrain">
                    <div className="battlemap-fields">
                      <label>
                        Width (cells)
                        <NumberField value={current.w ?? current.size} min={MIN_FOOTPRINT} max={MAX_FOOTPRINT} step={1} onChange={(v) => v != null && patchToken(current.id, { w: v })} ariaLabel="Footprint width in cells" />
                      </label>
                      <label>
                        Height (cells)
                        <NumberField value={current.h ?? current.size} min={MIN_FOOTPRINT} max={MAX_FOOTPRINT} step={1} onChange={(v) => v != null && patchToken(current.id, { h: v })} ariaLabel="Footprint height in cells" />
                      </label>
                    </div>
                    <label className="battlemap-check">
                      <input type="checkbox" checked={!!current.terrain?.difficult} onChange={(e) => patchTerrain(current, { difficult: e.target.checked })} />
                      Difficult terrain
                    </label>
                    <label className="battlemap-check">
                      <input type="checkbox" checked={!!current.terrain?.blocks} onChange={(e) => patchTerrain(current, { blocks: e.target.checked })} />
                      Blocks movement
                    </label>
                    <div className="bm-kchips" role="group" aria-label="Cover">
                      {([[undefined, 'No cover'], ['half', '½ cover'], ['three-quarters', '¾ cover']] as const).map(([v, label]) => (
                        <button
                          key={label}
                          type="button"
                          className={`bm-kchip${current.terrain?.cover === v ? ' on' : ''}`}
                          aria-pressed={current.terrain?.cover === v}
                          onClick={() => patchTerrain(current, { cover: v })}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
                <label>
                  Shape
                  <div className="seg" role="radiogroup" aria-label="Token shape">
                    {(['circle', 'square'] as TokenShape[]).map((sh) => (
                      <button
                        key={sh}
                        type="button"
                        className={`seg-btn${(current.shape ?? 'circle') === sh ? ' on' : ''}`}
                        role="radio"
                        aria-checked={(current.shape ?? 'circle') === sh}
                        onClick={() => patchToken(current.id, { shape: sh })}
                      >
                        {sh === 'circle' ? 'Circle' : 'Square'}
                      </button>
                    ))}
                  </div>
                </label>
                <TokenIconPicker
                  value={current.tokenIcon}
                  autoId={pickTokenIcon({ name: current.label }) ?? GENERIC_TOKEN_ICON}
                  onChange={(id) => patchToken(current.id, { tokenIcon: id })}
                />
                <label>
                  Emoji
                  <input
                    className="input"
                    value={current.icon ?? ''}
                    maxLength={4}
                    placeholder="🐴 (optional)"
                    onChange={(e) => patchToken(current.id, { icon: e.target.value || null })}
                  />
                </label>
                <div className="field">
                  <span className="faint" style={{ fontSize: 'var(--t-small, 11px)' }}>Token image (optional — overrides the emoji)</span>
                  <EntityImage
                    campaignId={scene.campaignId}
                    imageId={current.imageId ?? null}
                    onChange={(id) => patchToken(current.id, { imageId: id })}
                    label="token image"
                  />
                </div>
                {live.colorFor(current) !== current.color && (
                  <span className="faint" style={{ fontSize: 'var(--t-small, 11px)' }}>
                    Shown in {live.members.find((m) => m.userId === current.controlledBy)?.displayName ?? 'the player'}’s color while they control it.
                  </span>
                )}
                <div className="battlemap-swatches" role="radiogroup" aria-label="Token color">
                  {TOKEN_COLORS.map((c) => (
                    <button
                      key={c}
                      className={`battlemap-swatch${current.color === c ? ' on' : ''}`}
                      style={{ background: c }}
                      onClick={() => patchToken(current.id, { color: c })}
                      aria-label={`Color ${c}`}
                      aria-checked={current.color === c}
                      role="radio"
                    />
                  ))}
                </div>
                <label className="battlemap-check" title="Hidden tokens are never sent to players">
                  <input type="checkbox" checked={current.hidden === true} onChange={(e) => patchToken(current.id, { hidden: e.target.checked })} />
                  Hidden from players
                </label>
                {live.available && (
                  <label>
                    Controlled by
                    <select
                      className="select"
                      value={current.controlledBy ?? ''}
                      onChange={(e) => patchToken(current.id, { controlledBy: e.target.value || null })}
                      title="The player who can move this token on their screen"
                    >
                      <option value="">DM only</option>
                      {live.members.map((m) => (
                        <option key={m.userId} value={m.userId}>{m.displayName}</option>
                      ))}
                    </select>
                    {live.members.length === 0 && (
                      <span className="faint" style={{ fontSize: 'var(--t-small, 11px)' }}>Players appear here once they join with your invite code.</span>
                    )}
                  </label>
                )}
                {grid.lighting && kindOf0(current) !== 'door' && (
                  <TokenLighting token={current} npcs={npcs ?? []} characters={characters ?? []} patch={(p) => patchToken(current.id, p)} />
                )}
                {(kindOf0(current) !== 'door' || combatByToken[current.id]) && <TokenCombatControl
                  token={current}
                  combatant={current.combatantId ? combat.state.combatants.find((c) => c.id === current.combatantId) ?? null : null}
                  onAdd={() => addTokenToCombat(current)}
                  onRemove={() => removeTokenFromCombat(current)}
                  onFriendly={(v) => patchToken(current.id, { friendly: v })}
                  onDamage={(n) => current.combatantId && combat.adjustHp(current.combatantId, -n)}
                  onHeal={(n) => current.combatantId && combat.adjustHp(current.combatantId, n)}
                  onConditions={(conds) => current.combatantId && combat.patch(current.combatantId, { conditions: conds })}
                />}
                {otherFloors.length > 0 && (
                  <label className="field" style={{ margin: 0 }}>
                    <span className="faint" style={{ fontSize: 12 }}>Move token to floor</span>
                    <select className="select" style={{ minHeight: 44 }} value="" data-testid="move-to-floor" aria-label="Move token to floor"
                      onChange={(e) => e.target.value && sendToFloor(current, e.target.value)}>
                      <option value="">Choose a floor…</option>
                      {otherFloors.map((f) => <option key={f.id} value={f.id}>{floorName(f, floors)}</option>)}
                    </select>
                  </label>
                )}
                <div className="row" style={{ gap: 6 }}>
                  {current.npcId && (
                    <button className="btn small" onClick={() => openToken(current)}>View NPC</button>
                  )}
                  <button className="btn danger small" onClick={() => removeToken(current.id)}>
                    <Icon name="trash" size={13} color="inherit" /> Remove
                  </button>
                </div>
              </div>
  ) : null

  const fogBar = (
        <div className="battlemap-fogbar">
          <span className="battlemap-fogbar-label"><Icon name="cloud" size={14} /> Fog</span>
          <div className="seg-filter" role="group" aria-label="Fog brush">
            <button className={fogTool === 'reveal' ? 'active' : ''} onClick={() => setFogTool('reveal')}>Reveal</button>
            <button className={fogTool === 'hide' ? 'active' : ''} onClick={() => setFogTool('hide')}>Cover</button>
          </div>
          <div className="battlemap-fogbrush" title="Brush size (squares painted per stroke)">
            <span className="faint">Brush</span>
            <button className="btn ghost small" onClick={() => setFogBrush((b) => Math.max(0, b - 1))} disabled={fogBrush === 0} aria-label="Smaller brush">−</button>
            <span className="battlemap-fogbrush-val" aria-live="polite">{2 * fogBrush + 1}×{2 * fogBrush + 1}</span>
            <button className="btn ghost small" onClick={() => setFogBrush((b) => Math.min(FOG_BRUSH_MAX, b + 1))} disabled={fogBrush === FOG_BRUSH_MAX} aria-label="Larger brush">+</button>
          </div>
          <span className="faint">Drag across the map to {fogTool === 'reveal' ? 'reveal' : 'cover'} squares.</span>
          <label className="row" style={{ gap: 6, minHeight: 44, alignItems: 'center' }} title="As player tokens move, what they can see past walls and closed doors is revealed.">
            <input type="checkbox" data-testid="fog-auto" checked={!!fog.auto} disabled={!fog.auto && !walls.length && !wallDoors.length} onChange={(e) => setAutoFog(e.target.checked)} /> Automatic fog
          </label>
          {!fog.auto && !walls.length && !wallDoors.length && (
            <span className="faint" data-testid="fog-auto-why">Automatic fog needs walls. Draw them with Edit walls, or import a Dungeondraft map.</span>
          )}
          {fog.auto && (
            <button type="button" className={`btn small${fog.paused ? ' primary' : ''}`} aria-pressed={!!fog.paused} data-testid="fog-pause" onClick={toggleAutoPause}>
              Pause automatic fog
            </button>
          )}
          <div className="battlemap-fogbar-actions">
            <button className="btn ghost small" onClick={revealAllFog}>Reveal all</button>
            <button className="btn ghost small" data-testid="fog-reset" onClick={coverAllFog}>{fog.auto ? 'Reset explored area' : 'Cover all'}</button>
            <button className="btn ghost small" onClick={disableFog} title="Turn fog off — players see the whole map again">Turn off</button>
          </div>
        </div>
  )

  const drawBar = <DrawBar value={drawPick} onChange={setDrawPick} count={drawings.length} onUndo={undoDrawing} onClear={clearDrawings} />

  const measureBar = (
        <div className="battlemap-fogbar">
          <span className="battlemap-fogbar-label"><Icon name="ruler" size={14} style={{ verticalAlign: '-2px' }} /> Ruler</span>
          <span className="faint">Drag across the map to measure. Distances use 5-ft squares (diagonals count as 5 ft).</span>
        </div>
  )

  // Spell names to suggest: those the selected token's stat block mentions come first.
  const selNpc = npcs?.find((n) => n.id === tokens.find((t) => t.id === selectedToken)?.npcId)
  const mentioned = spellsMentioned((selNpc?.statBlockData?.spellcasting ?? []).map((e) => `${e.name} ${e.text}`).join(' '))
  const spellSuggestions = [...mentioned, ...COMMON_SPELLS.filter((c) => !mentioned.some((m) => m.name === c.name))]
  const templateBar = (
        <div className="battlemap-fogbar battlemap-templatebar">
          <span className="battlemap-fogbar-label"><Icon name="sparkles" size={14} /> Templates</span>
          <div className="seg-filter" role="group" aria-label="Template shape">
            {TEMPLATE_SHAPES.map((s) => (
              <button key={s.shape} className={templateShape === s.shape ? 'active' : ''} onClick={() => armTemplate(s.shape)} title={s.label}>
                <svg width={16} height={16} viewBox="0 0 16 16" style={{ fill: 'currentColor', verticalAlign: 'middle' }}>{s.glyph}</svg> {s.label}
              </button>
            ))}
          </div>
          <label className="battlemap-tpl-size" title={templateShape === 'circle' ? 'Radius in feet' : 'Length in feet'}>
            <span className="faint">{templateShape === 'circle' ? 'Radius' : 'Length'}</span>
            <NumberField value={templateSizeFt} min={5} max={200} step={5} onChange={(v) => v != null && setTemplateSizeFt(v)} ariaLabel="Template size in feet" />
            <span className="faint">ft</span>
          </label>
          <div className="bm-kchips" role="group" aria-label="Template presets">
            {TEMPLATE_PRESETS.map((p) => (
              <button
                key={p.id}
                type="button"
                className={`bm-kchip${templateShape === p.shape && templateSizeFt === p.sizeFt && !templateLabel ? ' on' : ''}`}
                aria-pressed={templateShape === p.shape && templateSizeFt === p.sizeFt && !templateLabel}
                onClick={() => armPreset(p)}
              >
                {p.label}
              </button>
            ))}
          </div>
          <label className="battlemap-tpl-size" title="Optional caption. A known spell also sets the shape and size.">
            <span className="faint">Spell (optional)</span>
            <input
              className="input"
              list="bm-spell-list"
              value={templateLabel}
              onChange={(e) => pickSpellName(e.target.value)}
              placeholder="Fireball"
              aria-label="Spell name (optional)"
            />
            <datalist id="bm-spell-list">
              {spellSuggestions.map((sp) => (
                <option key={sp.name} value={sp.name}>{sp.shape} {sp.sizeFt} ft</option>
              ))}
            </datalist>
          </label>
          <div className="battlemap-tpl-colors" role="group" aria-label="Template color">
            {TEMPLATE_COLORS.map((c) => (
              <button
                key={c}
                className={`battlemap-tpl-swatch${templateColor === c ? ' active' : ''}`}
                style={{ background: c }}
                onClick={() => setTemplateColor(c)}
                aria-label={`Color ${c}`}
                aria-pressed={templateColor === c}
              />
            ))}
          </div>
          <span className="faint">
            {templateShape
              ? templateShape === 'circle'
                ? 'Click the map to drop the circle.'
                : `Press at the origin and drag to aim the ${templateShape}.`
              : 'Pick a shape, then place it on the map.'}
          </span>
          {templates.length > 0 && (
            <div className="battlemap-tpl-list">
              {templates.map((t) => (
                <span key={t.id} className="battlemap-tpl-chip" style={{ borderColor: t.color }}>
                  <span className="battlemap-tpl-dot" style={{ background: t.color }} />
                  {t.label ?? t.shape} {t.sizeFt}ft
                  <button className="battlemap-tpl-remove" onClick={() => removeTemplate(t.id)} aria-label="Remove template" title="Remove">×</button>
                </span>
              ))}
            </div>
          )}
          <div className="battlemap-fogbar-actions">
            <button className="btn ghost small" onClick={clearTemplates} disabled={templates.length === 0}>Clear all</button>
          </div>
        </div>
  )

  // The selected token's walking range, from its manual speed or its stat block.
  const ringToken = rangeOn && !preview ? tokens.find((t) => t.id === selectedToken) ?? null : null
  const ringSpeed = ringToken
    ? tokenCardData(ringToken, combatantOf(combat.state, ringToken), npcs?.find((n) => n.id === ringToken.npcId)).speedFt
    : null
  // T-133: the ring walks around blocking props, pays double on difficult ones,
  // passes through allies and stops at enemies. The DM sees the full ring.
  const obstacleOf = (t: SceneToken): ObstacleToken => ({ ...t, side: dmSide(t, combatantOf(combat.state, t)) })
  const rangeRing: RangeRing | null =
    ringToken && ringSquares(ringSpeed) > 0
      ? {
          token: ringToken,
          squares: ringSquares(ringSpeed),
          rule: rangeRule,
          obstacles: ringObstacles(obstacleOf(ringToken), tokens.map(obstacleOf)),
        }
      : null

  const doorSwings = useDoorSwings(still)
  const wallData: WallData = { walls, wallDoors, lights }
  const wallEditor = useWallEditor({
    grid,
    data: wallData,
    active: wallsEditing && !preview,
    commit: (next) => {
      touch()
      setWalls(next.walls)
      setWallDoors(next.wallDoors)
      setLights(next.lights)
    },
    mapCells: grid.cellPx > 0 ? { cols: Math.round(size.width / grid.cellPx), rows: Math.round(size.height / grid.cellPx) } : undefined,
    onDone: () => setWallsEditing(false),
  })
  function toggleWallEdit() {
    if (wallsEditing) {
      setWallsEditing(false)
      return
    }
    setAligning(false)
    setPreview(false)
    setFogTool(null)
    setDrawOn(false)
    setMeasuring(false)
    setTemplatesOpen(false)
    setTemplateShape(null)
    setSelectedToken(null)
    setShowWalls(true)
    lightTool.setActive(false)
    setWallsEditing(true)
  }
  const lightTool = useLightTool(grid, lights, (next) => {
    touch()
    setLights(next)
  })
  const placingLights = lightTool.active && !preview && !wallsEditing
  function toggleLightTool() {
    if (lightTool.active) return lightTool.setActive(false)
    setAligning(false)
    setPreview(false)
    setFogTool(null)
    setDrawOn(false)
    setMeasuring(false)
    setTemplatesOpen(false)
    setTemplateShape(null)
    setSelectedToken(null)
    setWallsEditing(false)
    setShowWalls(true)
    lightTool.setActive(true)
  }

  function pickLight(id: string) {
    if (!lightTool.active) toggleLightTool()
    lightTool.pick(id)
  }

  // Dynamic lighting on the DM's board: half strength, or as players see it in the preview.
  const lightingLayer = grid.lighting && (
    <LightingLayer
      calm={reduceEffects}
      instant={!!dragCell}
      grid={grid}
      width={size.width}
      height={size.height}
      segments={sightBlockers(walls, wallDoors)}
      bounds={mapBounds(grid, size.width, size.height)}
      glows={glowsOf(lights, tokens)}
      viewers={preview ? viewersOf(sensed.filter((t) => isPartyToken(t) && t.vision?.sees !== false)) : null}
      fogOn={fog.enabled}
    />
  )

  function toggleWallDoor(id: string) {
    touch()
    setWallDoors((ds) => ds.map((d) => (d.id === id && !d.locked ? { ...d, open: !d.open } : d)))
  }

  // Lock or unlock a door from the board (T-256). The same flag the wall editor's Locked box sets.
  function toggleWallDoorLock(id: string) {
    touch()
    setWallDoors((ds) => ds.map((d) => {
      if (d.id !== id) return d
      const { locked: _l, ...rest } = d
      return d.locked ? rest : { ...rest, locked: true }
    }))
  }

  // Open or close a door with its swing. In the wall editor the Open door button uses it too (T-254).
  const swingDoor = (id: string) => {
    const d = wallDoors.find((x) => x.id === id)
    if (d) toggleWithSwing(d, doorSwings, toggleWallDoor)
  }

  const board = (
        <Tabletop
          calm={reduceEffects}
          pings={pings}
          wallTool={(wallsEditing && !preview) || placingLights}
          onBoardTap={placingLights ? lightTool.onBoardTap : wallEditor.onBoardTap}
          onBoardHover={placingLights ? undefined : wallEditor.onBoardHover}
          onBoardContext={wallEditor.onBoardContext}
          overlays={
            <>
              {!preview && lightingLayer}
              <BoardOverlays
                grid={grid}
                width={size.width}
                height={size.height}
                viewer="dm"
                ring={rangeRing}
                tokens={boardTokens}
              />
              {(wallDoors.some((d) => d.anim) || (!preview && (hasWallData || wallsEditing))) && (
                <DmBoardDoors
                  swings={doorSwings}
                  showMarkers={!preview && (showWalls || wallsEditing)}
                  grid={grid}
                  walls={wallsEditing && !preview ? wallEditor.display.walls : walls}
                  wallDoors={wallsEditing && !preview ? wallEditor.display.wallDoors : preview ? wallDoors.filter((d) => !d.secret) : wallDoors}
                  lights={lights}
                  onToggleDoor={wallsEditing || preview || drawOn ? undefined : toggleWallDoor}
                  onLockDoor={wallsEditing || preview || drawOn ? undefined : toggleWallDoorLock}
                  onPickLight={wallsEditing || preview || aligning || measuring || fogTool || drawOn || templatesOpen ? undefined : pickLight}
                />
              )}
              {preview && lightingLayer}
              {wallsEditing && !preview && wallEditor.layer}
            </>
          }
          width={size.width}
          height={size.height}
          grid={grid}
          tokens={boardTokens}
          mapUrl={mapImage?.dataUrl ?? null}
          portraits={portraits ?? {}}
          selectedId={selectedToken}
          onSelect={setSelectedToken}
          focus={focus}
          onMoveToken={(id, col, row) => moveToken(id, { col, row })}
          onResizeToken={(id, size) => moveToken(id, { size })}
          onDeleteToken={removeToken}
          onOpenToken={openToken}
          aligning={aligning}
          onAlign={applyAlign}
          centerRef={centerRef}
          editable={!preview}
          canMoveToken={preview ? () => false : undefined}
          // T-181: drags show live to players, but only of tokens they can see.
          shareDrag={(t, cell) => live.isShowing && dragSharedWithPlayers(t, cell, fog, sight)}
          onDragToken={preview ? undefined : dragSight}
          fog={fog.enabled ? fog : null}
          fogTool={preview ? null : fogTool}
          fogBrush={fogBrush}
          onPaintFog={paintFog}
          combat={combatByToken}
          templates={[...templates, ...playerTemplates.templates]}
          templateTool={preview ? null : templateTool}
          onPlaceTemplate={placeTemplate}
          canEditTemplate={preview ? undefined : () => true}
          onChangeTemplate={changeTemplate}
          onRemoveTemplate={preview ? undefined : removeTemplateOnBoard}
          measureTool={!preview && measuring}
          drawings={drawings}
          drawTool={preview || !drawOn ? null : drawPick}
          onDraw={addDrawing}
          onErase={eraseDrawings}
          showGroups={studio && !preview}
          renderTokenPanel={(t) =>
            preview ? (
              hasFloatingStatus(combatByToken[t.id]) ? <TokenStatusCard token={t} combat={combatByToken[t.id]} /> : null
            ) : (
              <div className="tabletop-quickcombat">
                <div className="tabletop-quickcombat-head">
                  <div className="tabletop-quickcombat-name" title={t.label}>{t.label}</div>
                  {studio && (
                    <>
                      <button type="button" className="bm-icon-btn" onClick={() => duplicateToken(t)} aria-label={`Duplicate ${t.label}`} title="Duplicate this token">
                        <BmIcon name="duplicate" size={15} />
                      </button>
                      <button type="button" className="bm-icon-btn" onClick={() => removeToken(t.id)} aria-label={`Delete ${t.label}`} title="Delete this token">
                        <BmIcon name="trash" size={15} />
                      </button>
                    </>
                  )}
                </div>
                {kindOf0(t) === 'door' && (
                  <DoorPopup
                    door={t}
                    sceneId={scene.id}
                    scenes={scenes ?? []}
                    onLink={(patch) => patchToken(t.id, patch)}
                    onOpen={onOpenDoor ? () => onOpenDoor(t) : undefined}
                  />
                )}
                {/* A linked door isn't a combatant (T-237); one already in the fight keeps its controls. */}
                {(kindOf0(t) !== 'door' || combatByToken[t.id]) && (
                  <TokenCombatControl
                    token={t}
                    combatant={t.combatantId ? combat.state.combatants.find((c) => c.id === t.combatantId) ?? null : null}
                    onAdd={() => addTokenToCombat(t)}
                    onRemove={() => removeTokenFromCombat(t)}
                    onFriendly={(v) => patchToken(t.id, { friendly: v })}
                    onDamage={(n) => t.combatantId && combat.adjustHp(t.combatantId, -n)}
                    onHeal={(n) => t.combatantId && combat.adjustHp(t.combatantId, n)}
                    onConditions={(conds) => t.combatantId && combat.patch(t.combatantId, { conditions: conds })}
                  />
                )}
              </div>
            )
          }
        />
  )

  // ---- Monster groups (phase 4) ----------------------------------------------
  const [groupSel, setGroupSel] = useState<string[]>([])
  const makeMember = (t: SceneToken): Combatant => {
    const npc = t.npcId ? npcs?.find((n) => n.id === t.npcId) : undefined
    return npc ? combatantFromNpc(npc) : makeCombatant({ name: t.label || 'Combatant' })
  }
  function applyGroups(fn: (s: GroupState) => GroupState) {
    const s = fn({ tokens, groups, combat: combat.state })
    touch()
    setTokens(s.tokens)
    setGroups(s.groups)
    combat.setState(s.combat)
  }
  // A defeated member leaves its group and the turn order; a group of one dissolves.
  const reconciled = useRef<{ tokens: SceneToken[]; groups: SceneGroup[]; combat: CombatState } | null>(null)
  useEffect(() => {
    if (!studio) return
    // The combat store re-renders this component before the token and group updates below
    // apply. Skip a pass that sees the same input and the result we just wrote, or it
    // would repeat the same update until React gives up (T-99).
    const done = reconciled.current
    if (done && done.tokens === tokens && done.groups === groups && done.combat === combat.state) return
    const next = reconcileGroups({ tokens, groups, combat: combat.state })
    if (!next) return
    reconciled.current = { tokens, groups, combat: next.combat }
    touch()
    setTokens(next.tokens)
    setGroups(next.groups)
    combat.setState(next.combat)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [studio, tokens, groups, combat.state])
  // Single monsters: the + Init toggle adds or removes one slot.
  async function toggleSingleInitiative(t: SceneToken) {
    const existing = combatantOf(combat.state, t)
    if (existing) {
      removeTokenFromCombat(t)
      return
    }
    const base = makeMember(t)
    const c = t.hidden ? { ...base, hiddenFromPlayers: true } : base
    // In a combat players can see, the DM confirms before an NPC appears (T-100).
    if (!(await confirmReveal([c], combat.state.active))) return
    const rolled = combat.state.active ? { ...c, initiative: rollInitiative(c.dexMod) } : c
    touch()
    combat.setState((s) => resortKeepTurn({ ...s, combatants: [...s.combatants, rolled] }))
    patchToken(t.id, { combatantId: c.id })
  }

  // ---- Studio layout (round 2) ----------------------------------------------
  // Keyboard: I inspector, F full screen, V select, M measure, Esc closes the drawer.
  // (Hooks above run in every layout; this effect only acts in the studio.)
  const keyActions = useRef({ toggleInspector, fullscreen: () => {}, select: () => {}, measure: () => {}, range: () => {}, closeDrawer: () => {}, next: () => {}, togglePlay: () => {}, toggleDice: () => {} })
  const preview0 = preview
  function selectTool() {
    setFogTool(null)
    setDrawOn(false)
    setMeasuring(false)
    setTemplatesOpen(false)
    setTemplateShape(null)
    setAligning(false)
  }
  function setPreviewMode(on: boolean) {
    setPreview(on)
    setSelectedToken(null)
    selectTool()
  }
  keyActions.current = {
    toggleInspector,
    fullscreen: () => (expanded ? exitFullscreen() : enterFullscreen()),
    select: selectTool,
    measure: () => !preview0 && toggleMeasure(),
    range: toggleRange,
    closeDrawer: () => { setDrawerOpen(false); setPlayOpen(false) },
    togglePlay: () => runKit?.play && setPlayOpen((o) => !o),
    toggleDice: openDice,
    next: () => combat.state.active && combat.step(1),
  }
  useEffect(() => {
    if (!studio) return
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null
      if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable)) return
      if (e.metaKey || e.ctrlKey || e.altKey) return
      const k = e.key.toLowerCase()
      const a = keyActions.current
      if (k === 'i') a.toggleInspector()
      else if (k === 'f') a.fullscreen()
      else if (k === 'v') a.select()
      else if (k === 'm') a.measure()
      else if (k === 'r') a.range()
      else if (k === 'n') a.next()
      else if (k === '[') a.togglePlay()
      else if (k === 'd') a.toggleDice()
      else if (k === 'escape') a.closeDrawer()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [studio])

  function duplicateToken(t: SceneToken) {
    const overlaps = (c: number, r: number) =>
      tokens.some((o) => c < o.col + o.size && o.col < c + t.size && r < o.row + o.size && o.row < r + t.size)
    let col = t.col + t.size
    for (let i = 0; i < 50 && overlaps(col, t.row); i++) col += 1
    const m = /^(.*?)(\d+)$/.exec(t.label.trim())
    const used = new Set(tokens.map((o) => o.label))
    let label = `${t.label} copy`
    if (m) {
      for (let n = Number(m[2]) + 1; n < 1000; n++) {
        if (!used.has(`${m[1]}${n}`)) {
          label = `${m[1]}${n}`
          break
        }
      }
    }
    const copy: SceneToken = { ...t, id: newId(), col, label, combatantId: null, controlledBy: null }
    addTokenEntry(copy)
  }

  if (studio) {
    const kindOf = (t: SceneToken): TokenKind => resolveKind(t, combatantOf(combat.state, t))
    const hpOf = (t: SceneToken) => {
      const c = combatantOf(combat.state, t)
      return c && c.hp != null ? `${c.hp}/${c.maxHp ?? c.hp}` : null
    }
    const needle = tokenFilter.trim().toLowerCase()
    const shown = tokens.filter((t) => !needle || t.label.toLowerCase().includes(needle))
    const kindCounts = { character: 0, npc: 0, enemy: 0, prop: 0, door: 0 } as Record<TokenKind, number>
    for (const t of tokens) kindCounts[kindOf(t)]++
    const tokenGroups: { kind: TokenKind; title: string; list: SceneToken[] }[] = TOKEN_KINDS.filter(
      (k) => kindFilter === 'all' || kindFilter === k.kind,
    ).map((k) => ({ kind: k.kind, title: k.title, list: shown.filter((t) => kindOf(t) === k.kind) }))
    const setHiddenFor = (ids: Set<string>, hidden: boolean) => {
      touch()
      setTokens((ts) => ts.map((t) => (ids.has(t.id) ? { ...t, hidden } : t)))
    }
    const tool = fogTool ? 'fog' : drawOn ? 'draw' : measuring ? 'measure' : templatesOpen ? 'templates' : 'select'
    const railBtn = (id: string, icon: BmIconName, label: string, short: string, on: boolean, onClick: () => void) => (
      <button
        key={id}
        type="button"
        className={`bm-tool${on ? ' on' : ''}`}
        aria-pressed={on}
        aria-label={label}
        title={label}
        data-testid={`tool-${id}`}
        disabled={preview}
        onClick={onClick}
      >
        <BmIcon name={icon} size={20} />
        <span className="bm-tool-lbl" aria-hidden>{short}</span>
      </button>
    )
    const toggleFog = () => (fogTool ? exitFog() : enterFog())

    // What Run mode's tab bodies share with the board: the selection, and a pan to a combatant's token.
    const runCtx: RunStudioCtx = {
      selectedCombatantId: current ? combatantOf(combat.state, current)?.id ?? null : null,
      selectCombatants: (ids) => {
        const found = tokens.filter((t) => t.combatantId && ids.includes(t.combatantId))
        if (found.length === 0) return
        setSelectedToken(found[0].id)
        setFocus((f) => ({ ids: found.map((t) => t.id), seq: f.seq + 1 }))
      },
      colorOf: (id) => {
        const t = tokens.find((x) => x.combatantId === id)
        return t ? live.colorFor(t) : null
      },
    }
    // Which scene section the body shows: the folded Scene tab uses its sub-tab.
    const foldScene = runDocked
    const tabId = foldScene
      ? ['tokens', 'grid', 'map'].includes(inspTab) ? 'scene' : inspTab
      : inspTab === 'scene' ? 'tokens' : inspTab
    const sceneView = foldScene ? (tabId === 'scene' ? sceneSub : null) : tabId
    const inspMode = iw.win ? 'window' : asDrawer ? 'drawer' : inspFloat ? 'float' : 'docked'
    const inspectorEl = (
      <Inspector
        mode={inspMode}
        tab={tabId}
        onTab={setInspTab}
        extraTabs={runKit?.tabs}
        foldScene={foldScene}
        noun={runDocked ? 'panel' : 'inspector'}
        footer={
          sceneView === 'tokens' && current ? (
            <TokenCard
              data={tokenCardData(current, combatantOf(combat.state, current), npcs?.find((n) => n.id === current.npcId))}
              speedFt={current.speedFt ?? null}
              tags={terrainTags(current.terrain)}
              onSpeed={(v) => patchToken(current.id, { speedFt: v })}
              onOpenStatBlock={current.npcId ? () => setPeek({ kind: 'npc', id: current.npcId as string }) : undefined}
            />
          ) : undefined
        }
        onToggleFloat={() => setInspFloat((f) => !f)}
        onOpenWindow={isPhone ? undefined : iw.open}
        onClose={() => {
          if (iw.win) toggleInspector()
          else if (asDrawer) setDrawerOpen(false)
          else setDockOpen(false)
        }}
      >
        {runKit?.tabs.map((t) => tabId === t.id && <div key={t.id}>{typeof t.content === 'function' ? t.content(runCtx) : t.content}</div>)}
        {foldScene && tabId === 'scene' && (
          <div className="bm-seg bm-scene-sub" role="group" aria-label="Scene section">
            {(['tokens', 'grid', 'map'] as const).map((id) => (
              <button key={id} type="button" className={sceneSub === id ? 'on' : ''} aria-pressed={sceneSub === id} onClick={() => setSceneSub(id)}>
                {id === 'tokens' ? 'Tokens' : id === 'grid' ? 'Grid' : 'Map'}
              </button>
            ))}
          </div>
        )}
        {sceneView === 'tokens' && (
          <>
            <input
              className="bm-filter"
              placeholder="Filter tokens"
              value={tokenFilter}
              onChange={(e) => setTokenFilter(e.target.value)}
              aria-label="Filter tokens"
            />
            {tokens.length > 0 && <KindChips counts={kindCounts} value={kindFilter} onChange={setKindFilter} />}
            {tokens.length === 0 && <p className="faint bm-empty">No tokens yet. Use Add token or Add object in the tool rail.</p>}
            {tokenGroups.map((g) => {
              const isFoes = g.kind === 'enemy'
              if (g.list.length === 0 && !(isFoes && groups.length > 0)) return null
              const pickable = g.list.filter((t) => {
                const c = combatantOf(combat.state, t)
                return !t.groupId && !(c && c.hp != null && c.hp <= 0)
              })
              const picked = groupSel.filter((id) => pickable.some((t) => t.id === id))
              return (
                <div key={g.kind} className="bm-group" data-testid={`bm-section-${g.kind}`}>
                  <SectionHead
                    kind={g.kind}
                    title={g.title}
                    count={g.list.length}
                    collapsed={folded.includes(g.kind)}
                    onToggle={() => toggleFolded(g.kind)}
                    onSelectAll={isFoes ? () => setGroupSel(pickable.map((t) => t.id)) : undefined}
                    onHideAll={() => setHiddenFor(new Set(g.list.map((t) => t.id)), true)}
                    onShowAll={() => setHiddenFor(new Set(g.list.map((t) => t.id)), false)}
                  />
                  {!folded.includes(g.kind) && isFoes &&
                    groups.map((grp) => {
                      const mem = tokens.filter((t) => t.groupId === grp.id)
                      const first = mem[0] ? makeMember(mem[0]) : null
                      return (
                        <GroupBox
                          key={grp.id}
                          group={grp}
                          members={mem.map((m) => ({ id: m.id, label: m.label, hp: memberHp(grp, m.id) }))}
                          inInitiative={groupInInitiative(tokens, grp, combat.state)}
                          onUngroup={() => applyGroups((s) => ungroup(s, grp.id))}
                          onInit={(v) => applyGroups((s) => setGroupInit(s, grp.id, v))}
                          onRoll={() => applyGroups((s) => rollGroupInit(s, grp.id, first?.dexMod ?? 0))}
                          onToggleInitiative={async () => {
                            if (!groupInInitiative(tokens, grp, combat.state)) {
                              // Adding a group puts every member in the order: confirm once for the group.
                              const adding = tokens.filter((t) => t.groupId === grp.id).map((t) => ({ ...makeMember(t), name: t.label || 'Combatant', hiddenFromPlayers: !!t.hidden }))
                              if (!(await confirmReveal(adding, combat.state.active))) return
                            }
                            applyGroups((s) =>
                              groupInInitiative(s.tokens, grp, s.combat) ? removeGroupFromInitiative(s, grp.id) : addGroupToInitiative(s, grp.id, makeMember),
                            )
                          }}
                          onHp={(v) => applyGroups((s) => setGroupHp(s, grp.id, v))}
                          onMemberHp={(id, v) => applyGroups((s) => setGroupHp(s, grp.id, v, id))}
                        />
                      )
                    })}
                  {!folded.includes(g.kind) && g.list.map((t) => {
                    const c = combatantOf(combat.state, t)
                    const grp = t.groupId ? groups.find((x) => x.id === t.groupId) : undefined
                    const prepHp = grp ? memberHp(grp, t.id) : null
                    const pill = hpOf(t) ?? (prepHp != null ? `${prepHp}/${prepHp}` : null)
                    const down = !!c && c.hp != null && c.hp <= 0
                    return (
                      <TokenRow
                        key={t.id}
                        label={t.label}
                        color={live.colorFor(t)}
                        hp={pill}
                        hidden={t.hidden === true}
                        selected={t.id === selectedToken}
                        dead={down}
                        lead={
                          isFoes ? (
                            <input
                              type="checkbox"
                              className="bm-check"
                              aria-label={`Select ${t.label} for a group`}
                              checked={groupSel.includes(t.id)}
                              disabled={!!t.groupId || down}
                              onChange={(e) => setGroupSel((s) => (e.target.checked ? [...s, t.id] : s.filter((x) => x !== t.id)))}
                            />
                          ) : undefined
                        }
                        trail={
                          g.kind === 'prop' && terrainTags(t.terrain).length > 0 ? (
                            <span className="bm-terrain-pill" data-testid="bm-terrain-tag">{terrainTags(t.terrain).join(' · ')}</span>
                          ) : isFoes && !t.groupId ? (
                            <button
                              type="button"
                              className={`bm-init${c ? ' on' : ''}`}
                              disabled={down}
                              aria-pressed={!!c}
                              aria-label={`${c ? 'Remove' : 'Add'} ${t.label} ${c ? 'from' : 'to'} initiative`}
                              title="Add to or remove from the turn order"
                              onClick={() => toggleSingleInitiative(t)}
                            >
                              {c ? '✓ Init' : '+ Init'}
                            </button>
                          ) : undefined
                        }
                        onSelect={() => setSelectedToken(t.id)}
                        onToggleHidden={() => patchToken(t.id, { hidden: !t.hidden })}
                      />
                    )
                  })}
                  {!folded.includes(g.kind) && isFoes && picked.length >= 2 && (
                    <button
                      type="button"
                      className="bm-btn primary bm-group-btn"
                      onClick={() => {
                        applyGroups((s) => createGroup(s, picked, makeMember, (t) => makeMember(t).hp))
                        setGroupSel([])
                      }}
                    >
                      Group {picked.length} monsters
                    </button>
                  )}
                </div>
              )
            })}
            {tokenEditor && (
              <div className="bm-detail">
                <div className="bm-group-title">Selected token</div>
                {tokenEditor}
              </div>
            )}
          </>
        )}
        {sceneView === 'grid' && gridSection}
        {sceneView === 'map' && (
          <section>
            <h4>Map</h4>
            {mapImage ? (
              <p className="faint" style={{ fontSize: 12 }}>
                {mapImage.width}×{mapImage.height}px · {formatBytes(mapImage.bytes)} · {cols}×{rows} squares
              </p>
            ) : (
              <p className="faint" style={{ fontSize: 12 }}>
                This board is a blank grid ({cols}×{rows} squares). Upload a map image from the overflow menu in the top bar.
                A landscape image around 16:10 (for example 2400×1500 px) fills the default view. Images over {MAP_MAX_DIM}px on a side are shrunk to fit.
              </p>
            )}
            {scene.source?.credit && (
              <p className="faint" style={{ fontSize: 12 }}>
                Map art:{' '}
                <CreditText credit={scene.source.credit} url={scene.source.creditUrl} />
              </p>
            )}
            {uploadError && <p style={{ color: 'var(--danger)', fontSize: 13 }}>{uploadError}</p>}
            <h4>Lighting</h4>
            <LightingSettings grid={grid} lights={lights} setGrid={setGridField} setLights={(next) => { touch(); setLights(next) }} />
            <label className="battlemap-check">
              <input
                type="checkbox"
                data-testid="reduce-effects"
                checked={reduceEffects}
                onChange={(e) => { setReduceEffects(e.target.checked); void updateCampaign(campaign.id, { reduceEffects: e.target.checked }) }}
              />
              Reduce effects for everyone
            </label>
            <p className="faint" style={{ fontSize: 12 }}>No gliding tokens, swinging doors, flicker or fades, for you or your players. For slow phones.</p>
            <h4>Ambient light</h4>
            <div className="bm-kchips" role="group" aria-label="Ambient light">
              {(['bright', 'dim', 'dark'] as const).map((l) => (
                <button
                  key={l}
                  type="button"
                  className={`bm-kchip${(grid.light ?? 'bright') === l ? ' on' : ''}`}
                  aria-pressed={(grid.light ?? 'bright') === l}
                  onClick={() => setGridField({ light: l, darkness: undefined })}
                >
                  {l[0].toUpperCase() + l.slice(1)}
                </button>
              ))}
            </div>
            {grid.light && grid.light !== 'bright' && (
              <p className="faint" style={{ fontSize: 12 }}>Players see the full {grid.light} tint. You see it at half strength so prep stays readable.</p>
            )}
          </section>
        )}
      </Inspector>
    )
    // In its own window the same element renders there through a portal, so the
    // window reads and writes the page's live state. The page keeps a stub.
    const inspector = iw.win ? (
      <>
        {createPortal(inspectorEl, iw.win.document.body)}
        {inspVisible && (
          <aside className="bm-insp bm-stub bm-stub-float" data-testid="bm-inspector-stub">
            <div className="bm-stub-title">{runDocked ? 'The panel' : 'Inspector'} is in its own window</div>
            <p className="faint" style={{ fontSize: 13, margin: 0 }}>
              {iw.onTop
                ? 'This window stays on top of other windows. Close it to dock the ' + (runDocked ? 'panel' : 'inspector') + ' again.'
                : 'This browser cannot keep a separate window on top, so it can hide behind other windows. Chrome and Edge 116 or later can keep it on top.'}
            </p>
            <button type="button" className="bm-btn" onClick={toggleInspector}>
              Bring it back
            </button>
          </aside>
        )}
      </>
    ) : (
      inspVisible && inspectorEl
    )

    const flyoutBar = preview ? null : wallsEditing ? <WallEditBar ed={wallEditor} onToggleDoor={swingDoor} /> : lightTool.active ? <LightBar tool={lightTool} /> : fogTool ? fogBar : drawOn ? drawBar : measuring ? measureBar : templatesOpen ? templateBar : null
    const campBase = `/campaign/${campaign.id}`
    const liveEl = live.available &&
    (live.isShowing ? (
      <button
        type="button"
        className="bm-btn bm-live-on"
        disabled={live.busy}
        onClick={live.stop}
        title="Players can see this map live. Click to take it down."
      >
        <span className="battlemap-live-dot" aria-hidden />
        <span className="bm-lbl">{live.busy ? 'Working…' : 'Live · Stop'}</span>
      </button>
    ) : (
      <button
        type="button"
        className="bm-btn"
        disabled={live.busy || !live.sessionLive}
        onClick={live.show}
        aria-label={live.otherShowing ? 'Show this map instead' : 'Show to players'}
        title={
          !live.sessionLive
            ? 'Players see battle maps during a live session. Start one with the Run session button.'
            : live.otherShowing
              ? `Players are seeing “${live.otherName}”. This swaps it for this map.`
              : 'Show this map in your players’ live session'
        }
      >
        <BmIcon name="broadcast" />
        <span className="bm-lbl">{live.busy ? 'Working…' : live.otherShowing ? 'Show instead' : 'Show to players'}</span>
      </button>
    ))


    // Docked Run mode: its own top bar. One bar, one of each control.
    const runHeader = runDocked ? (
      <header className="bm-top bm-top-run" data-testid="run-top">
        {runKit?.topStart}
        {scenes && onSelectScene && (
          <BmMenu
            label="Switch battle map"
            trigger={
              <>
                <BmIcon name="map" />
                <span className="run-mapname">{scene.name || 'Untitled map'}</span>
                <BmIcon name="chevron-down" size={14} />
              </>
            }
          >
            {(close) => (
              <>
                {scenes.map((sc) => (
                  <button
                    key={sc.id}
                    type="button"
                    role="menuitemradio"
                    aria-checked={sc.id === scene.id}
                    className={`bm-item${sc.id === scene.id ? ' on' : ''}`}
                    onClick={() => { onSelectScene(sc.id); close() }}
                  >
                    {sc.name || 'Untitled map'}
                  </button>
                ))}
                <div className="bm-menu-sep" />
                {onNewScene && (
                  <button type="button" role="menuitem" className="bm-item" onClick={() => { close(); onNewScene() }}>
                    <BmIcon name="plus" size={16} /> New map
                  </button>
                )}
                {onFromMyMaps && (
                  <button type="button" role="menuitem" className="bm-item" onClick={() => { close(); onFromMyMaps() }}>
                    <BmIcon name="map" size={16} /> From My maps
                  </button>
                )}
                <Link to={`${campBase}/battlemap`} role="menuitem" className="bm-item" onClick={close}>
                  <BmIcon name="map" size={16} /> Edit this map
                </Link>
              </>
            )}
          </BmMenu>
        )}
        {runKit?.topMid}
        <span className="bm-spacer" />
        {runKit?.topEnd}
        {liveEl}
        {expanded && (
          <button
            type="button"
            className="bm-btn"
            aria-label="Exit full screen"
            title="Exit full screen (F)"
            data-testid="map-fullscreen"
            onClick={exitFullscreen}
          >
            <BmIcon name="fullscreen-exit" size={16} /> <span className="bm-lbl">Exit full screen</span>
          </button>
        )}
        <button
          type="button"
          className="bm-btn bm-sq"
          aria-label="Undo"
          title="Undo (Ctrl or Cmd+Z)"
          data-testid="bm-undo"
          disabled={(wallsEditing ? !wallEditor.canUndo : historyDepth.undo === 0) || preview}
          onClick={() => (wallsEditing ? wallEditor.undo() : undo())}
        >
          <BmIcon name="undo" />
          <span className="bm-sq-lbl" aria-hidden>Undo</span>
        </button>
        <button
          type="button"
          className="bm-btn bm-sq"
          aria-label="Redo"
          title="Redo (Ctrl or Cmd+Shift+Z)"
          data-testid="bm-redo"
          disabled={(wallsEditing ? !wallEditor.canRedo : historyDepth.redo === 0) || preview}
          onClick={() => (wallsEditing ? wallEditor.redo() : redo())}
        >
          <BmIcon name="redo" />
          <span className="bm-sq-lbl" aria-hidden>Redo</span>
        </button>
        <button
          type="button"
          className={`bm-btn bm-sq${inspVisible ? ' on' : ''}`}
          aria-pressed={inspVisible}
          aria-label="Run panel"
          title="Show or hide the run panel (I)"
          onClick={toggleInspector}
        >
          <BmIcon name="inspector" />
          <span className="bm-sq-lbl" aria-hidden>Panel</span>
        </button>
      </header>
    ) : null

    return (
      <>
      {!expanded && doorBar}
      <div
        className={`bm-studio${expanded ? ' expanded' : ''}${isPhone ? ' phone' : ''}${isLand ? ' land' : ''}${
          (asDrawer && drawerOpen && inspMode !== 'window') || (isPhone && expanded && !runKit && notesOpen) ? ' drawer-open' : ''
        }`}
        data-testid="bm-studio"
      >
        <input ref={fileRef} type="file" accept="image/*" hidden onChange={(e) => uploadMap(e.target.files?.[0])} />
        <input ref={tokenImageRef} type="file" accept="image/*" hidden onChange={(e) => addTokenFromImage(e.target.files)} />

        {runHeader}
        {expanded && doorBar}
        {!runDocked && (
        <header className="bm-top">
          <nav className="bm-crumb" aria-label="Breadcrumb">
            <Link to={campBase}>{campaign.name}</Link>
            <span aria-hidden>/</span>
            <span aria-current="page">Battle Map</span>
          </nav>
          {!isPhone && scenes && onSelectScene && (
            <BmMenu
              label="Switch battle map"
              trigger={
                <>
                  <BmIcon name="map" />
                  <span className="bm-lbl">Maps</span>
                  <BmIcon name="chevron-down" size={14} />
                </>
              }
            >
              {(close) => (
                <>
                  {scenes.map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      role="menuitemradio"
                      aria-checked={s.id === scene.id}
                      className={`bm-item${s.id === scene.id ? ' on' : ''}`}
                      onClick={() => {
                        onSelectScene(s.id)
                        close()
                      }}
                    >
                      {s.name || 'Untitled map'}
                    </button>
                  ))}
                  {onFromMyMaps && (
                    <>
                      <div className="bm-menu-sep" />
                      <button type="button" role="menuitem" className="bm-item" onClick={() => { close(); onFromMyMaps() }}>
                        <BmIcon name="map" size={16} /> From My maps
                      </button>
                    </>
                  )}
                </>
              )}
            </BmMenu>
          )}
          {!isPhone && onNewScene && (
            <button type="button" className="bm-btn" onClick={onNewScene} aria-label="New battle map" title="New battle map">
              <BmIcon name="plus" />
              <span className="bm-lbl">New map</span>
            </button>
          )}
          <input
            className="bm-name"
            value={name}
            onChange={(e) => {
              touch()
              setName(e.target.value)
            }}
            aria-label="Battle map name"
          />
          <span className="bm-spacer" />
          <div className="bm-seg" role="group" aria-label="View">
            <button type="button" className={!preview ? 'on' : ''} aria-pressed={!preview} onClick={() => setPreviewMode(false)}>
              Edit
            </button>
            <button
              type="button"
              className={preview ? 'on' : ''}
              aria-pressed={preview}
              onClick={() => setPreviewMode(true)}
              title="See the map exactly as players will: hidden tokens gone, no DM controls"
            >
              Preview<span className="bm-lbl"> as player</span>
            </button>
          </div>
          <button
            type="button"
            className={`bm-btn bm-sq${inspVisible ? ' on' : ''}`}
            aria-pressed={inspVisible}
            aria-label="Inspector"
            title="Show or hide the scene inspector (I)"
            onClick={toggleInspector}
          >
            <BmIcon name="inspector" />
            <span className="bm-sq-lbl" aria-hidden>Panel</span>
          </button>
          {expanded && !runKit && (
            <button
              type="button"
              className={`bm-btn bm-sq${notesOpen ? ' on' : ''}`}
              aria-pressed={notesOpen}
              aria-label="Session notes"
              title={notesOpen ? 'Hide session notes' : 'Show session notes beside the map'}
              onClick={toggleNotes}
            >
              <BmIcon name="notes" />
              <span className="bm-sq-lbl" aria-hidden>Notes</span>
            </button>
          )}
          {!isPhone && (
            <>
              <button
                type="button"
                className="bm-btn bm-sq"
                aria-label="Undo"
                title="Undo (Ctrl or Cmd+Z)"
                data-testid="bm-undo"
                disabled={(wallsEditing ? !wallEditor.canUndo : historyDepth.undo === 0) || preview}
                onClick={() => (wallsEditing ? wallEditor.undo() : undo())}
              >
                <BmIcon name="undo" />
                <span className="bm-sq-lbl" aria-hidden>Undo</span>
              </button>
              <button
                type="button"
                className="bm-btn bm-sq"
                aria-label="Redo"
                title="Redo (Ctrl or Cmd+Shift+Z)"
                data-testid="bm-redo"
                disabled={(wallsEditing ? !wallEditor.canRedo : historyDepth.redo === 0) || preview}
                onClick={() => (wallsEditing ? wallEditor.redo() : redo())}
              >
                <BmIcon name="redo" />
                <span className="bm-sq-lbl" aria-hidden>Redo</span>
              </button>
            </>
          )}
          {!isPhone && liveEl}
          {expanded && (
            <button
              type="button"
              className="bm-btn"
              aria-label="Exit full screen"
              title="Exit full screen (F)"
              data-testid="map-fullscreen"
              onClick={exitFullscreen}
            >
              <BmIcon name="fullscreen-exit" size={16} /> <span className="bm-lbl">Exit full screen</span>
            </button>
          )}
          {!runKit && (
          <Link to={`/run/${campaign.id}`} className="bm-btn primary" title="At-the-table screen: session notes, what's in play, combat and dice">
            <BmIcon name="play" size={16} />
            <span className="bm-lbl">Run session</span>
          </Link>
          )}
          <BmMenu label="More actions" buttonClassName="bm-btn bm-sq" panelClassName="bm-menu-right" trigger={<><BmIcon name="more" /><span className="bm-sq-lbl" aria-hidden>More</span></>}>
            {(close) => (
              <>
                {isPhone && (
                  <>
                    <button type="button" role="menuitem" className="bm-item" data-testid="bm-undo" disabled={(wallsEditing ? !wallEditor.canUndo : historyDepth.undo === 0) || preview} onClick={() => { close(); if (wallsEditing) wallEditor.undo(); else undo() }}>
                      <BmIcon name="undo" size={16} /> Undo
                    </button>
                    <button type="button" role="menuitem" className="bm-item" data-testid="bm-redo" disabled={(wallsEditing ? !wallEditor.canRedo : historyDepth.redo === 0) || preview} onClick={() => { close(); if (wallsEditing) wallEditor.redo(); else redo() }}>
                      <BmIcon name="redo" size={16} /> Redo
                    </button>
                    <div className="bm-menu-sep" />
                    <div className="bm-menu-title">Battle maps</div>
                    {scenes?.map((s) => (
                      <button
                        key={s.id}
                        type="button"
                        role="menuitemradio"
                        aria-checked={s.id === scene.id}
                        className={`bm-item${s.id === scene.id ? ' on' : ''}`}
                        onClick={() => { close(); onSelectScene?.(s.id) }}
                      >
                        {s.name || 'Untitled map'}
                      </button>
                    ))}
                    {onNewScene && (
                      <button type="button" role="menuitem" className="bm-item" onClick={() => { close(); onNewScene() }}>
                        <BmIcon name="plus" size={16} /> New map
                      </button>
                    )}
                    {!runKit && (
                      <button type="button" role="menuitem" className="bm-item" onClick={() => { close(); expanded ? exitFullscreen() : enterFullscreen() }}>
                        <BmIcon name={expanded ? 'fullscreen-exit' : 'fullscreen'} size={16} /> {expanded ? 'Exit full screen' : 'Full screen'}
                      </button>
                    )}
                    {live.available && (
                      <button
                        type="button"
                        role="menuitem"
                        className="bm-item"
                        disabled={live.busy || (!live.isShowing && !live.sessionLive)}
                        onClick={() => { close(); live.isShowing ? live.stop() : live.show() }}
                      >
                        <BmIcon name="broadcast" size={16} /> {live.isShowing ? 'Stop showing to players' : live.otherShowing ? 'Show this map instead' : 'Show to players'}
                      </button>
                    )}
                    <div className="bm-menu-sep" />
                  </>
                )}
                <button type="button" role="menuitem" className="bm-item" disabled={uploading} onClick={() => { close(); fileRef.current?.click() }}>
                  <BmIcon name="upload" size={16} /> {uploading ? 'Processing…' : imageId ? 'Replace map' : 'Upload map'}
                </button>
                {imageId && (
                  <button type="button" role="menuitem" className="bm-item" onClick={() => { close(); removeMap() }}>
                    <BmIcon name="map" size={16} /> Remove map image
                  </button>
                )}
                {onPublishToLibrary && (
                  <button type="button" role="menuitem" className="bm-item" onClick={() => { close(); onPublishToLibrary() }}>
                    <BmIcon name="library" size={16} /> Publish to library
                  </button>
                )}
                {onBrowseLibrary && (
                  <button type="button" role="menuitem" className="bm-item" onClick={() => { close(); onBrowseLibrary() }}>
                    <BmIcon name="library" size={16} /> Browse library
                  </button>
                )}
                {onFromMyMaps && (
                  <button type="button" role="menuitem" className="bm-item" onClick={() => { close(); onFromMyMaps() }}>
                    <BmIcon name="map" size={16} /> From My maps
                  </button>
                )}
                {onImportDd2vtt && (
                  <button type="button" role="menuitem" className="bm-item" data-testid="dd2vtt-open-menu" onClick={() => { close(); onImportDd2vtt() }}>
                    <BmIcon name="upload" size={16} /> Import Dungeondraft map
                  </button>
                )}
                <button type="button" role="menuitemcheckbox" aria-checked={wallsEditing} className={`bm-item${wallsEditing ? ' on' : ''}`} data-testid="walls-edit-menu" onClick={() => { close(); toggleWallEdit() }}>
                  <BmIcon name="map" size={16} /> Edit walls
                </button>
                <button type="button" role="menuitemcheckbox" aria-checked={lightTool.active} className={`bm-item${lightTool.active ? ' on' : ''}`} data-testid="light-tool-menu" onClick={() => { close(); toggleLightTool() }}>
                  <BmIcon name="map" size={16} /> Place lights
                </button>
                {hasWallData && (
                  <button type="button" role="menuitemcheckbox" aria-checked={showWalls} className={`bm-item${showWalls ? ' on' : ''}`} data-testid="walls-toggle" onClick={() => { close(); setShowWalls((v) => !v) }}>
                    <BmIcon name="eye" size={16} /> Show walls, doors and lights
                  </button>
                )}
                <button
                  type="button"
                  role="menuitem"
                  className="bm-item danger"
                  onClick={async () => {
                    close()
                    const ok = await confirm({
                      title: 'Delete battle map?',
                      message: (
                        <>
                          Delete <strong>{scene.name}</strong> and its map image? This can't be undone.
                        </>
                      ),
                      confirmLabel: 'Delete',
                      danger: true,
                    })
                    if (ok) {
                      dirty.current = false
                      unsaved.current = null
                      if (live.isShowing) await live.stop()
                      await deleteScene(scene.id)
                      onDeleted()
                    }
                  }}
                >
                  <BmIcon name="trash" size={16} /> Delete map
                </button>
              </>
            )}
          </BmMenu>
        </header>
        )}

        <div className="bm-work">
          <div className="bm-rail" role="toolbar" aria-orientation="vertical" aria-label="Map tools">
            {phoneFull && (
              <>
                <button
                  type="button"
                  className="bm-tool"
                  aria-label={runKit ? 'Back to session notes' : 'Exit full screen'}
                  title={runKit ? 'Back to session notes' : 'Exit full screen'}
                  data-testid="tool-exit-fs"
                  onClick={exitFullscreen}
                >
                  <BmIcon name={runKit ? 'notes' : 'fullscreen-exit'} size={20} />
                  <span className="bm-tool-lbl" aria-hidden>{runKit ? 'Notes' : 'Exit'}</span>
                </button>
                <hr />
              </>
            )}
            {railBtn('select', 'select', 'Select (V)', 'Select', tool === 'select', selectTool)}
            {railBtn('measure', 'measure', 'Measure (M)', 'Measure', tool === 'measure', toggleMeasure)}
            <button
              type="button"
              className={`bm-tool${rangeOn ? ' on' : ''}`}
              aria-pressed={rangeOn}
              aria-label="Range ring (R)"
              title="Range ring (R): show how far the selected token can move"
              data-testid="tool-range"
              disabled={preview}
              onClick={toggleRange}
            >
              <BmIcon name="range" size={20} />
              <span className="bm-tool-lbl" aria-hidden>Range</span>
            </button>
            <hr />
            {railBtn('fog', 'fog', 'Fog of war', 'Fog', tool === 'fog', toggleFog)}
            {railBtn('templates', 'templates', 'Area templates', 'Areas', tool === 'templates', toggleTemplates)}
            {railBtn('draw', 'draw', 'Draw on the map', 'Draw', tool === 'draw', toggleDraw)}
            <hr />
            <BmMenu
              label="Add token"
              className="bm-rail-menu"
              buttonClassName="bm-tool"
              panelClassName="bm-menu-side"
              trigger={<><BmIcon name="add-token" size={20} /><span className="bm-tool-lbl" aria-hidden>Token</span></>}
            >
              {(close) => (
                <>
                  <div className="bm-menu-title">Add from NPC</div>
                  <div className="bm-seg bm-add-as" role="group" aria-label="Add as">
                    {(['enemy', 'npc'] as const).map((k) => (
                      <button key={k} type="button" className={npcAddKind === k ? 'on' : ''} aria-pressed={npcAddKind === k} onClick={() => setNpcAddKind(k)}>
                        {k === 'enemy' ? 'As Enemy' : 'As NPC'}
                      </button>
                    ))}
                  </div>
                  <div className="bm-menu-scroll">
                    {npcs?.length ? (
                      npcs.map((n) => (
                        <button key={n.id} type="button" role="menuitem" className="bm-item" onClick={() => { addNpcToken(n.id); close() }}>
                          {n.name}
                        </button>
                      ))
                    ) : (
                      <p className="faint bm-empty">No NPCs yet.</p>
                    )}
                  </div>
                  <div className="bm-menu-sep" />
                  <button type="button" role="menuitem" className="bm-item" onClick={() => { addToken({ label: `Token ${tokens.length + 1}` }); close() }}>
                    <BmIcon name="plus" size={16} /> Custom token
                  </button>
                  <button type="button" role="menuitem" className="bm-item" onClick={() => { close(); tokenImageRef.current?.click() }}>
                    <BmIcon name="upload" size={16} /> From an image
                  </button>
                </>
              )}
            </BmMenu>
            <BmMenu
              label="Add object"
              className="bm-rail-menu"
              buttonClassName="bm-tool"
              panelClassName="bm-menu-side"
              trigger={<><BmIcon name="add-object" size={20} /><span className="bm-tool-lbl" aria-hidden>Object</span></>}
            >
              {(close) => (
                <div className="bm-presets">
                  <div className="bm-presets-head">Scenery</div>
                  {TOKEN_PRESETS.map((p) => (
                    <button
                      key={p.label}
                      type="button"
                      role="menuitem"
                      className="bm-preset"
                      title={p.label}
                      onClick={() => {
                        addToken({ label: p.label, tokenIcon: EMOJI_TOKEN_ICONS[p.icon] ?? null, icon: EMOJI_TOKEN_ICONS[p.icon] ? null : p.icon, shape: p.shape, kind: 'prop' })
                        close()
                      }}
                    >
                      <span aria-hidden>{p.icon}</span>
                      <span>{p.label}</span>
                    </button>
                  ))}
                  <div className="bm-menu-sep bm-presets-wide" />
                  <div className="bm-presets-head">Goes to another map</div>
                  <button
                    type="button"
                    role="menuitem"
                    className="bm-preset bm-preset-link bm-presets-wide"
                    title="Map door: opens another battle map. Starts hidden from players."
                    data-testid="add-door"
                    onClick={() => {
                      addToken({ ...doorTokenDefaults(), shape: 'square' })
                      close()
                    }}
                  >
                    <span aria-hidden><Icon name="map" size={20} /></span>
                    <span>Map door</span>
                  </button>
                </div>
              )}
            </BmMenu>
            {!expanded && (
              <button
                type="button"
                className="bm-tool"
                aria-label="Full screen"
                title="Full screen (F)"
                data-testid="map-fullscreen"
                onClick={enterFullscreen}
              >
                <BmIcon name="fullscreen" size={20} />
                <span className="bm-tool-lbl" aria-hidden>Full</span>
              </button>
            )}
            {runDocked && runKit?.play && (
              <>
                <span className="bm-rail-grow" />
                <hr />
                <button
                  type="button"
                  className={`bm-tool bm-play-btn${playOpen ? ' on' : ''}`}
                  aria-pressed={playOpen}
                  aria-expanded={playOpen}
                  aria-label="In play"
                  title="In play ([)"
                  data-testid="tool-inplay"
                  onClick={() => setPlayOpen((o) => !o)}
                >
                  <BmIcon name="pin" size={20} />
                  <span className="bm-tool-lbl" aria-hidden>In play</span>
                  {runKit.play.count > 0 && <span className="bm-badge">{runKit.play.count}</span>}
                </button>
              </>
            )}
          </div>

          {runDocked && runKit?.play && playOpen && (
            <aside className="bm-play" aria-label="In play" data-testid="run-inplay">
              <div className="bm-play-hd">
                <strong>In play</strong>
                <button type="button" className="bm-icon-btn" aria-label="Close In play" title="Close (Esc)" onClick={() => setPlayOpen(false)}>
                  <BmIcon name="close" size={16} />
                </button>
              </div>
              <div className="bm-play-body">{runKit.play.content}</div>
            </aside>
          )}

          {expanded && !runKit && notesOpen && (
            <div className={`bm-notes${isPhone ? ' bm-notes-drawer' : ''}`}>
              <SessionNotesPanel campaignId={campaign.id} initialSessionId={notesSessionId} onWikiLink={peekByName} />
            </div>
          )}

          <div className={runDocked ? 'bm-mapcol' : 'bm-mapcol bm-contents'}>
          <div className="bm-map" ref={mapElRef}>
            {runDocked && runKit?.mapOverlay && <div className="bm-voice">{runKit.mapOverlay}</div>}
            {board}
            {preview && (
              <div className="bm-banner" role="status">
                <BmIcon name="eye" size={15} /> Player preview: this is what players see
                {tokens.some((t) => t.hidden) ? ` (${tokens.filter((t) => t.hidden).length} hidden)` : ''}
                {!live.isShowing && live.available && '. Not shown to players yet'}
              </div>
            )}
            <TurnStrip
              state={combat.state}
              looks={Object.fromEntries(tokens.filter((t) => t.combatantId).map((t) => [t.combatantId as string, { color: live.colorFor(t) }]))}
              groupNames={Object.fromEntries(groups.map((g) => [g.id, g.name]))}
              onStart={combat.start}
              onNext={() => combat.step(1)}
              onSelect={runDocked ? runCtx.selectCombatants : undefined}
            />
            {flyoutBar && (
              <div className={'bm-flyout' + (wallsEditing && flyDown ? ' bm-flyout-down' : '')}>
                {flyoutBar}
                {wallsEditing && (
                  <button type="button" className="btn small bm-flyout-dock" data-testid="we-dock" onClick={() => setFlyDown((v) => !v)}>
                    {flyDown ? 'Move panel to top' : 'Move panel to bottom'}
                  </button>
                )}
              </div>
            )}
            {installHint && !rotateHint && (
              <div className="bm-install" role="status">
                <strong>Install for full screen</strong>
                <span>In Safari, tap Share, then Add to Home Screen. The installed app has no browser bars.</span>
                <button type="button" className="bm-icon-btn" aria-label="Dismiss" onClick={() => setInstallHint(false)}>
                  <BmIcon name="close" size={14} />
                </button>
              </div>
            )}
            {rotateHint && (
              <div className="bm-hint bm-rotate" role="status">
                Rotate for more room
                <button type="button" className="bm-icon-btn" aria-label="Dismiss" onClick={() => setRotateHint(false)}>
                  <BmIcon name="close" size={14} />
                </button>
              </div>
            )}
            {hintOn && !rotateHint && !iw.error && tool === 'select' && !preview && !aligning && (
              <div className="bm-hint">{isPhone ? 'Drag a token to move it. Pinch to zoom.' : 'Drag tokens to move. Arrow keys nudge.'}</div>
            )}
            {(live.error || iw.error) && (
              <div className="bm-notice" role="status">
                {live.error && <span style={{ color: 'var(--danger)' }}>{live.error}</span>}
                {iw.error && (
                  <span style={{ color: 'var(--danger)' }}>
                    {iw.error}{' '}
                    <button type="button" className="bm-link" onClick={iw.clearError}>Dismiss</button>
                  </span>
                )}
              </div>
            )}

            {asDrawer && drawerOpen && <div className="bm-scrim" onClick={() => setDrawerOpen(false)} aria-hidden />}
            {inspMode !== 'docked' && inspMode !== 'window' && inspector}
            {inspMode === 'window' && inspector}
          </div>
          </div>
          {inspMode === 'docked' && inspector}
        </div>

        {peek && world && (
          <SidePanel title={peekName ?? 'Peek'} onClose={() => setPeek(null)}>
            <Peek kind={peek.kind} id={peek.id} world={world} campaignId={scene.campaignId} onWikiLink={peekByName} />
          </SidePanel>
        )}
      </div>
      </>
    )
  }

  return (
    <div className={`battlemap-editor${expanded ? ' expanded' : ''}${panelOpen ? '' : ' panel-closed'}${tight ? ' tight' : ''}`}>
      <input
        ref={fileRef}
        type="file"
        accept="image/*"
        style={{ display: 'none' }}
        onChange={(e) => uploadMap(e.target.files?.[0])}
      />

      <div className="row between" style={{ gap: 12, marginBottom: 12, flexWrap: 'wrap' }}>
        <div className="row" style={{ gap: 8, flex: tight ? '1 1 100%' : '1 1 260px', minWidth: 0 }}>
          {scenes && onSelectScene && (
            <select
              className="select battlemap-switch"
              value={scene.id}
              onChange={(e) => onSelectScene(e.target.value)}
              aria-label="Switch battle map"
              title="Switch battle map"
            >
              {scenes.map((s) => (
                <option key={s.id} value={s.id}>{s.name || 'Untitled map'}</option>
              ))}
            </select>
          )}
          <input
            className="input"
            style={{ flex: '1 1 140px', minWidth: 120, maxWidth: tight ? undefined : 320, fontWeight: 600 }}
            value={name}
            onChange={(e) => {
              touch()
              setName(e.target.value)
            }}
            aria-label="Battle map name"
          />
          {onNewScene && (
            <button className="btn small" onClick={onNewScene} title="New battle map">
              <Icon name="plus" size={14} /> {tight ? null : 'New'}
            </button>
          )}
          {onPublishToLibrary && (
            <button className="btn small" onClick={onPublishToLibrary} title="Publish this map to the battle map library">
              <Icon name="upload" size={14} /> {tight ? null : 'Publish to library'}
            </button>
          )}
          {onBrowseLibrary && (
            <button className="btn small" onClick={onBrowseLibrary} title="Browse the battle map library">
              <Icon name="map" size={14} /> {tight ? null : 'Library'}
            </button>
          )}
          {onImportDd2vtt && (
            <button className="btn small" onClick={onImportDd2vtt} title="Import a Dungeondraft map (.dd2vtt)" style={{ minHeight: 44 }}>
              <Icon name="upload" size={14} /> {tight ? null : 'Import Dungeondraft map'}
            </button>
          )}
          <button className={`btn small${wallsEditing ? ' primary' : ''}`} aria-pressed={wallsEditing} data-testid="walls-edit-classic" onClick={toggleWallEdit} title="Draw and fix walls and doors by hand. Only you see them." style={{ minHeight: 44 }}>
            <Icon name="pencil" size={14} color={wallsEditing ? 'inherit' : undefined} /> {tight ? null : 'Edit walls'}
          </button>
          <button className={`btn small${lightTool.active ? ' primary' : ''}`} aria-pressed={lightTool.active} data-testid="light-tool-classic" onClick={toggleLightTool} title="Place torches, lanterns and magical darkness on the map." style={{ minHeight: 44 }}>
            <Icon name="sparkles" size={14} color={lightTool.active ? 'inherit' : undefined} /> {tight ? null : 'Place lights'}
          </button>
          {hasWallData && (
            <button className={`btn small${showWalls ? ' primary' : ''}`} aria-pressed={showWalls} data-testid="walls-toggle-classic" onClick={() => setShowWalls((v) => !v)} title="Draw the walls, doors and lights over the map. Only you see them." style={{ minHeight: 44 }}>
              <Icon name="eye" size={14} color={showWalls ? 'inherit' : undefined} /> {tight ? null : 'Show walls, doors and lights'}
            </button>
          )}
        </div>
        <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
          {live.available && (
            live.isShowing ? (
              <button className="btn small battlemap-live-on" disabled={live.busy} onClick={live.stop} title="Players can see this map live. Click to take it down.">
                <span className="battlemap-live-dot" aria-hidden /> {live.busy ? 'Working…' : 'Live · Stop showing'}
              </button>
            ) : (
              live.sessionLive ? (
                <button
                  className="btn primary small"
                  disabled={live.busy}
                  onClick={live.show}
                  title={live.otherShowing ? `Players are seeing “${live.otherName}”. This swaps it for this map.` : 'Show this map in your players’ live session'}
                >
                  <Icon name="eye" size={14} color="inherit" /> {live.busy ? 'Working…' : live.otherShowing ? 'Show this map instead' : 'Show to players'}
                </button>
              ) : (
                // Players only see maps inside a live session (Run mode).
                <span className="battlemap-needs-session" title="Players see battle maps during a live session. Start one with the Run session button.">
                  <button className="btn small" disabled>
                    <Icon name="eye" size={14} /> Show to players
                  </button>
                  {!tight && <span className="faint">Start a live session first</span>}
                </span>
              )
            )
          )}
          <button
            className={`btn small${preview ? ' primary' : ''}`}
            onClick={() => {
              setPreview((p) => !p)
              setSelectedToken(null)
              setAligning(false)
              setFogTool(null)
              setDrawOn(false)
              setMeasuring(false)
              setTemplatesOpen(false)
              setTemplateShape(null)
            }}
            title="See the map exactly as players will: hidden tokens gone, no DM controls"
          >
            <Icon name={preview ? 'eye-off' : 'eye'} size={14} color={preview ? 'inherit' : undefined} /> {tight ? null : preview ? 'Exit player preview' : 'Preview as player'}
          </button>
          <button
            className={`btn small${fogTool ? ' primary' : ''}`}
            onClick={fogTool ? exitFog : enterFog}
            title="Fog of war: cover the map and reveal only where the party has been"
          >
            <Icon name="cloud" size={14} color={fogTool ? 'inherit' : undefined} /> {tight ? null : fogTool ? 'Done' : 'Fog'}
          </button>
          <button
            className={`btn small${drawOn ? ' primary' : ''}`}
            onClick={toggleDraw}
            title="Draw lines and shapes on the map that players can see"
          >
            <Icon name="pencil" size={14} color={drawOn ? 'inherit' : undefined} /> {tight ? null : drawOn ? 'Done' : 'Draw'}
          </button>
          <button
            className={`btn small${measuring ? ' primary' : ''}`}
            onClick={toggleMeasure}
            title="Ruler: drag on the map to measure distance in feet"
          >
            <Icon name="ruler" size={14} color={measuring ? 'inherit' : undefined} /> {tight ? null : measuring ? 'Done' : 'Measure'}
          </button>
          <button
            className={`btn small${templatesOpen ? ' primary' : ''}`}
            onClick={toggleTemplates}
            title="Area templates: place a spell circle, cone, or line that players can see"
          >
            <Icon name="sparkles" size={14} color={templatesOpen ? 'inherit' : undefined} /> {tight ? null : templatesOpen ? 'Done' : 'Templates'}
          </button>
          {expanded && (
            <button
              className={`btn small${notesOpen ? ' primary' : ''}`}
              onClick={() => setNotesOpen((o) => !o)}
              title={notesOpen ? 'Hide session notes' : 'Show session notes beside the map'}
            >
              <Icon name="file-text" size={14} color={notesOpen ? 'inherit' : undefined} /> {notesOpen ? 'Hide notes' : 'Notes'}
            </button>
          )}
          <button
            className={`btn small${expanded ? ' primary' : ''}`}
            onClick={expanded ? exitFullscreen : enterFullscreen}
            title={expanded ? 'Exit full screen (Esc)' : 'Fill the whole screen with the battle map'}
          >
            <Icon name={expanded ? 'minimize' : 'maximize'} size={14} color={expanded ? 'inherit' : undefined} />
            {!tight && (expanded ? ' Exit full screen' : ' Full screen')}
          </button>
          {tight ? (
            // Narrow (Run mode's pane): tuck the less-used actions into a menu.
            <details className="battlemap-more" ref={moreRef}>
              <summary className="btn ghost small" title="More actions">⋯</summary>
              <div className="battlemap-more-menu" onClick={() => moreRef.current?.removeAttribute('open')}>
                {secondary}
              </div>
            </details>
          ) : (
            secondary
          )}
        </div>
      </div>
      {uploadError && <p style={{ color: 'var(--danger)', fontSize: 13 }}>{uploadError}</p>}
      {scene.source?.credit && (
        <p className="faint" style={{ fontSize: 12, margin: '4px 0' }}>
          Map art:{' '}
          <CreditText credit={scene.source.credit} url={scene.source.creditUrl} />
        </p>
      )}
      {!mapImage && (
        <p className="faint" style={{ fontSize: 12, margin: '0 0 8px' }}>
          Tip: a landscape image around 16:10 (for example 2400×1500 px) fills the default view with no
          empty bands or cut-off edges. Other shapes still work — they just leave margins until you zoom.
          Images over {MAP_MAX_DIM}px on a side are shrunk to fit.
        </p>
      )}
      {live.error && <p style={{ color: 'var(--danger)', fontSize: 13 }}>{live.error}</p>}
      {preview && (
        <div className="battlemap-preview-banner">
          <Icon name="eye" size={14} /> Player preview: this is what players see
          {tokens.some((t) => t.hidden) ? ` (${tokens.filter((t) => t.hidden).length} hidden token${tokens.filter((t) => t.hidden).length === 1 ? '' : 's'} not shown)` : ''}.
          {!live.isShowing && live.available && ' This map isn’t shown to players yet.'}
        </div>
      )}
      {wallsEditing && !preview && <WallEditBar ed={wallEditor} onToggleDoor={swingDoor} />}
      {placingLights && <LightBar tool={lightTool} />}
      {fogTool && fogBar}
      {drawOn && !preview && drawBar}
      {measuring && measureBar}
      {templatesOpen && templateBar}
      {mapImage && (
        <p className="faint" style={{ fontSize: 12, margin: '0 0 8px' }}>
          {mapImage.width}×{mapImage.height}px · {formatBytes(mapImage.bytes)} · {cols}×{rows} squares
        </p>
      )}

      <div className={`battlemap-body${expanded && notesOpen ? ' with-notes' : ''}`}>
        {expanded && notesOpen && (
          <SessionNotesPanel campaignId={campaign.id} initialSessionId={notesSessionId} onWikiLink={peekByName} />
        )}
        {board}

        <aside className="battlemap-side" hidden={!panelOpen || preview}>
          {gridSection}

          <section>
            <h4>Tokens</h4>
            <select
              className="select"
              value=""
              onChange={(e) => {
                if (e.target.value) addNpcToken(e.target.value)
              }}
              aria-label="Add a token from an NPC"
            >
              <option value="">＋ Add from NPC…</option>
              {npcs?.map((n) => (
                <option key={n.id} value={n.id}>{n.name}</option>
              ))}
            </select>
            <button
              className="btn small"
              style={{ width: '100%', marginTop: 6 }}
              onClick={() => setAddTokenOpen((o) => !o)}
              aria-expanded={addTokenOpen}
            >
              <Icon name="plus" size={14} /> Add object token
            </button>
            {addTokenOpen && (
              <div className="battlemap-token-palette">
                {TOKEN_PRESETS.map((p) => (
                  <button
                    key={p.label}
                    type="button"
                    className="battlemap-token-preset"
                    title={p.label}
                    onClick={() => {
                      addToken({ label: p.label, tokenIcon: EMOJI_TOKEN_ICONS[p.icon] ?? null, icon: EMOJI_TOKEN_ICONS[p.icon] ? null : p.icon, shape: p.shape })
                      setAddTokenOpen(false)
                    }}
                  >
                    <span className="battlemap-token-preset-emoji" aria-hidden>{p.icon}</span>
                    <span className="battlemap-token-preset-label">{p.label}</span>
                  </button>
                ))}
                <button
                  type="button"
                  className="battlemap-token-preset battlemap-token-preset-custom"
                  title="Drop a token from your own image (a photo or token art)"
                  onClick={() => tokenImageRef.current?.click()}
                >
                  <span className="battlemap-token-preset-emoji" aria-hidden><Icon name="upload" size={18} /></span>
                  <span className="battlemap-token-preset-label">Upload</span>
                </button>
                <button
                  type="button"
                  className="battlemap-token-preset battlemap-token-preset-custom"
                  title="A blank token you can rename, recolor, shape and give an image or emoji"
                  onClick={() => {
                    addToken({ label: `Token ${tokens.length + 1}` })
                    setAddTokenOpen(false)
                  }}
                >
                  <span className="battlemap-token-preset-emoji" aria-hidden>＋</span>
                  <span className="battlemap-token-preset-label">Custom</span>
                </button>
                <input
                  ref={tokenImageRef}
                  type="file"
                  accept="image/*"
                  hidden
                  onChange={(e) => addTokenFromImage(e.target.files)}
                />
              </div>
            )}

              {tokenEditor ?? (
                <p className="faint" style={{ fontSize: 12, marginTop: 10 }}>
                  Drag tokens to move them; they snap to the grid. Click a token to select it, then drag its corner handle (or press + / −) to resize. Arrow keys nudge it, Delete removes it, and double-click an NPC token to see its stat block.
                </p>
              )}

            {tokens.length > 0 && (
              <ul className="battlemap-token-list">
                {tokens.map((t) => (
                  <li key={t.id}>
                    <button
                      className={`linklike${t.id === selectedToken ? ' on' : ''}`}
                      onClick={() => setSelectedToken(t.id)}
                    >
                      <span className="battlemap-dot" style={{ background: live.colorFor(t) }} />
                      {t.label}
                      {t.hidden && <Icon name="eye-off" size={12} />}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </aside>
      </div>

      {peek && world && (
        <SidePanel title={peekName ?? 'Peek'} onClose={() => setPeek(null)}>
          <Peek kind={peek.kind} id={peek.id} world={world} campaignId={scene.campaignId} onWikiLink={peekByName} />
        </SidePanel>
      )}
    </div>
  )
}

/** Token footprint from a stat-block size ("Large" → 2 cells). */
function sizeFromStatBlock(size: string | undefined): number {
  switch ((size ?? '').toLowerCase()) {
    case 'large':
      return 2
    case 'huge':
      return 3
    case 'gargantuan':
      return 4
    default:
      return 1
  }
}


/** The combat controls in a selected token's side panel: add/remove the token
 *  from the tracker, apply damage/heal right on the map, and (for a DM-run
 *  non-PC) mark it friendly so players see its HP. */
function TokenCombatControl({
  token,
  combatant,
  onAdd,
  onRemove,
  onFriendly,
  onDamage,
  onHeal,
  onConditions,
}: {
  token: SceneToken
  combatant: Combatant | null
  onAdd: () => void
  onRemove: () => void
  onFriendly: (v: boolean) => void
  onDamage: (n: number) => void
  onHeal: (n: number) => void
  onConditions: (conds: string[]) => void
}) {
  const [amount, setAmount] = useState('')
  if (!combatant) {
    return (
      <button className="btn small" onClick={onAdd} title="Track this token in the combat tracker">
        <Icon name="swords" size={13} /> Add to combat
      </button>
    )
  }
  const ally = combatant.isPC || !!token.controlledBy
  const apply = (heal: boolean) => {
    const n = parseInt(amount, 10)
    if (!Number.isFinite(n) || n <= 0) return
    heal ? onHeal(n) : onDamage(n)
    setAmount('')
  }
  return (
    <div className="battlemap-combat-ctl">
      <div className="row between" style={{ alignItems: 'center' }}>
        <span className="faint" style={{ fontSize: 12, display: 'inline-flex', alignItems: 'center', gap: 4 }}>
          <Icon name="swords" size={13} /> In combat
          {combatant.hp != null && ` · ${combatant.hp}/${combatant.maxHp ?? combatant.hp} HP`}
        </span>
        <button className="btn ghost small" onClick={onRemove}>Remove</button>
      </div>
      <div className="battlemap-dmg-row">
        <input
          className="input"
          type="number"
          min={1}
          inputMode="numeric"
          placeholder="Amount"
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter') apply(e.shiftKey) }}
          aria-label="Damage or heal amount"
          style={{ width: 78 }}
        />
        <button className="btn small" onClick={() => apply(false)} title="Apply damage (Enter)">Damage</button>
        <button className="btn ghost small" onClick={() => apply(true)} title="Heal (Shift+Enter)">Heal</button>
      </div>
      <ConditionPicker value={combatant.conditions} onChange={onConditions} />
      {ally ? (
        <span className="faint" style={{ fontSize: 'var(--t-small, 11px)' }}>Players see its HP (party ally).</span>
      ) : (
        <label className="battlemap-check" title="Players see this token's real HP, like a party ally">
          <input type="checkbox" checked={token.friendly === true} onChange={(e) => onFriendly(e.target.checked)} />
          Friendly — players see its HP
        </label>
      )}
    </div>
  )
}

/** Confirmation strip after a publish; links to the Manage list. */
function publishNote(note: string | null, dismiss: () => void, toast = false) {
  if (!note) return null
  return (
    <p className={toast ? 'bm-toast' : 'faint'} role="status" style={{ fontSize: 13, margin: '8px 0' }} data-testid="publish-note">
      {note} <Link to="/tools/battlemaps/manage">Open Manage</Link> to preview and publish it.{' '}
      <button className="btn ghost small" onClick={dismiss}>Dismiss</button>
    </p>
  )
}
