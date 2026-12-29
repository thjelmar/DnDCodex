import { useEffect, useMemo, useRef, useState, type ComponentProps, type ReactNode } from 'react'
import { useIsPhone } from '../lib/usePhone'
import type { RunTab, RunStudioCtx } from '../components/battlemap/Inspector'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db/db'
import { createScene, createSession, updateSession } from '../db/repo'
import { SceneEditor } from './BattleMapPage'
import { CampaignMissing } from '../auth/CampaignMissing'
import { LiveSceneKeeper } from './LiveSceneKeeper'
import { LiveCombatKeeper } from './LiveCombatKeeper'
import { RichTextEditor } from '../components/RichTextEditor'
import { NotesSaveStatus, type SaveState } from '../components/NotesSaveStatus'
import { clearDraft, getDraft, setDraft } from '../lib/noteDrafts'
import type { Editor } from '@tiptap/react'
import { SidePanel } from '../components/SidePanel'
import { StatBlockView } from '../components/StatBlockEditor'
import { DicePanel } from '../components/DiceRoller'
import { TableRollToasts } from '../components/TableRollToasts'
import { useTableDiceHost } from '../lib/useTableDice'
import { Icon, type IconName } from '../components/Icon'
import { BmIcon } from '../components/battlemap/BmIcon'
import { BmMenu } from '../components/battlemap/BmMenu'
import { PlayerSharingBar } from '../components/PlayerSharing'
import { useCombat, useCombatState, CombatantRow, AddCustom, combatantFromNpc } from '../components/CombatRoster'
import { InitiativeList } from '../components/InitiativeList'
import { RunTimer } from '../components/RunTimer'
import { RunHandouts } from '../components/RunHandouts'
import { useFromMyMaps } from '../components/MyMaps'
import { useKeepFullScreen } from '../lib/useFullscreen'
import { useKeptStore } from '../lib/useKeptState'
import { JoinVoiceButton } from '../components/JoinVoiceButton'
import { VoiceRoster } from '../components/VoiceRoster'
import { useCampaignVoice } from '../lib/useDiscordLink'
import type { DiscordChannelRef } from '../lib/discord'
import { useAuth } from '../auth/AuthProvider'
import { useLiveSessionState } from '../lib/useLiveSession'
import { startLiveSession, endLiveSession } from '../auth/cloud'
import { getLiveScene, stopLiveScene } from '../auth/liveScene'
import { showSceneToPlayers } from './useDmLiveScene'
import { parseLeadingInt } from '../lib/combat'
import { formatDate, todayISODate } from '../lib/format'
import { isRichTextEmpty, wikiTargets } from '../lib/richtext'
import type { Campaign, Id, Item, Location, Note, NPC, Scene, Session } from '../db/types'

// Run mode: the DM's at-the-table screen for one session. Three columns — what's
// in play (entities the session's notes link to, plus manual pins), the session's
// notes, and a compact combat tracker + dice roller. Everything reuses existing
// data: notes autosave to the session, combat is the same localStorage combat as
// the full tracker, and pins are a per-campaign localStorage list.

export type PeekKind = 'npc' | 'location' | 'item' | 'note'

interface PlayEntity {
  kind: PeekKind
  id: Id
  name: string
  sub: string
  npc?: NPC
}

const KIND_ORDER: PeekKind[] = ['npc', 'location', 'item', 'note']
const KIND_HEADING: Record<PeekKind, string> = { npc: 'NPCs', location: 'Locations', item: 'Items', note: 'Notes' }
const KIND_ICON: Record<PeekKind, IconName> = { npc: 'user', location: 'pin', item: 'swords', note: 'file-text' }
const KIND_SECTION: Record<PeekKind, string> = { npc: 'npcs', location: 'locations', item: 'items', note: 'notes' }

const pinKey = (kind: PeekKind, id: Id) => `${kind}:${id}`
const pinsStorageKey = (campaignId: Id) => `codex.runPins.${campaignId}`

function loadPins(campaignId: Id): string[] {
  try {
    const raw = localStorage.getItem(pinsStorageKey(campaignId))
    const v = raw ? JSON.parse(raw) : []
    return Array.isArray(v) ? v : []
  } catch {
    return []
  }
}

export function RunPage() {
  const { campaignId = '' } = useParams()
  const [params, setParams] = useSearchParams()
  const combat = useCombat()
  const isPhone = useIsPhone()

  // `?? null` so a missing campaign reads as "not found", not "still loading".
  const campaign = useLiveQuery(async () => (await db.campaigns.get(campaignId)) ?? null, [campaignId])
  const sessions = useLiveQuery(
    () => db.sessions.where('campaignId').equals(campaignId).reverse().sortBy('date'),
    [campaignId],
  )
  const world = useLiveQuery(async () => {
    const [npcs, locations, items, notes] = await Promise.all([
      db.npcs.where('campaignId').equals(campaignId).toArray(),
      db.locations.where('campaignId').equals(campaignId).toArray(),
      db.items.where('campaignId').equals(campaignId).toArray(),
      db.notes.where('campaignId').equals(campaignId).toArray(),
    ])
    return { npcs, locations, items, notes }
  }, [campaignId])
  const links = useLiveQuery(() => db.links.where('campaignId').equals(campaignId).toArray(), [campaignId])

  // Newest session by default; ?session=<id> picks another (and survives refresh).
  const session = sessions?.find((s) => s.id === params.get('session')) ?? sessions?.[0] ?? null

  const [pins, setPins] = useState<string[]>(() => loadPins(campaignId))
  useEffect(() => {
    try { localStorage.setItem(pinsStorageKey(campaignId), JSON.stringify(pins)) } catch { /* ignore */ }
  }, [campaignId, pins])
  const togglePin = (kind: PeekKind, id: Id) => {
    const k = pinKey(kind, id)
    setPins((p) => (p.includes(k) ? p.filter((x) => x !== k) : [...p, k]))
  }

  const [peek, setPeek] = useState<{ kind: PeekKind; id: Id } | null>(null)
  // Center pane: session notes or the battle map (remembered per campaign).
  const centerKey = `codex.runCenter.${campaignId}`
  const [center, setCenterState] = useState<'notes' | 'map'>(() => {
    try { return localStorage.getItem(centerKey) === 'map' ? 'map' : 'notes' } catch { return 'notes' }
  })
  // A map just shown from the "Start live session" offer: open it in the pane.
  const [requestedMap, setRequestedMap] = useState<Id | null>(null)
  const setCenter = (c: 'notes' | 'map') => {
    setCenterState(c)
    try { localStorage.setItem(centerKey, c) } catch { /* ignore */ }
  }

  // Every NPC/location/item/note as a lookup, by composite key and by name.
  const index = useMemo(() => {
    const byKey = new Map<string, PlayEntity>()
    const byName = new Map<string, PlayEntity>()
    if (!world) return { byKey, byName }
    const put = (e: PlayEntity) => {
      byKey.set(pinKey(e.kind, e.id), e)
      const n = e.name.trim().toLowerCase()
      if (n && !byName.has(n)) byName.set(n, e)
    }
    world.npcs.forEach((n) => put({ kind: 'npc', id: n.id, name: n.name, sub: [n.role, n.race].filter(Boolean).join(' · '), npc: n }))
    world.locations.forEach((l) => put({ kind: 'location', id: l.id, name: l.name, sub: l.type }))
    world.items.forEach((i) => put({ kind: 'item', id: i.id, name: i.name, sub: [i.rarity, i.category].filter(Boolean).join(' · ') }))
    world.notes.forEach((n) => put({ kind: 'note', id: n.id, name: n.title, sub: 'World note' }))
    return { byKey, byName }
  }, [world])

  // What's in play: wiki links in this session's notes, explicit Connections to
  // the session, then manual pins. Each entity appears once, with why it's here.
  const inPlay = useMemo(() => {
    const out = new Map<string, { e: PlayEntity; linked: boolean; pinned: boolean }>()
    const add = (e: PlayEntity | undefined, how: 'linked' | 'pinned') => {
      if (!e) return
      const k = pinKey(e.kind, e.id)
      const cur = out.get(k) ?? { e, linked: false, pinned: false }
      cur[how] = true
      out.set(k, cur)
    }
    if (session) {
      for (const t of [...wikiTargets(session.dmNotes), ...wikiTargets(session.notes)]) {
        add(index.byName.get(t.toLowerCase()), 'linked')
      }
      for (const l of links ?? []) {
        if (l.fromKind === 'session' && l.fromId === session.id) add(index.byKey.get(`${l.toKind}:${l.toId}`), 'linked')
        if (l.toKind === 'session' && l.toId === session.id) add(index.byKey.get(`${l.fromKind}:${l.fromId}`), 'linked')
      }
    }
    pins.forEach((k) => add(index.byKey.get(k), 'pinned'))
    return [...out.values()]
  }, [session, links, pins, index])

  function peekByName(target: string) {
    const e = index.byName.get(target.trim().toLowerCase())
    if (e) setPeek({ kind: e.kind, id: e.id })
  }

  function addToCombat(npc: NPC) {
    combat.addCombatants([combatantFromNpc(npc)])
  }

  async function newSession() {
    const s = await createSession(campaignId, {
      title: `Session ${(sessions?.length ?? 0) + 1}`,
      date: todayISODate(),
    }, { draft: true })
    setParams({ session: s.id }, { replace: true })
  }

  // Shared dice while a live session runs: your rolls go to the players, and theirs come to you (T-266).
  const { user, profile } = useAuth()
  const liveNow = useLiveSessionState(campaignId).live
  useTableDiceHost({
    campaignId: liveNow ? campaignId : null,
    startedAt: liveNow?.startedAt,
    userId: user?.id,
    name: profile?.display_name || 'DM',
    isDm: true,
  })

  // The verified Discord link, or the old pasted one (T-304).
  const { voice, verified: voiceVerified } = useCampaignVoice(campaign)

  if (campaign === undefined || sessions === undefined) {
    return <div className="content faint">Loading…</div>
  }
  if (!campaign) {
    // Signed out, this asks the DM to sign in instead (T-178).
    return <CampaignMissing />
  }

  const peekEntity = peek ? index.byKey.get(pinKey(peek.kind, peek.id)) : undefined

  // The "In play" pins and rows: the left column, and a tab in the phone map drawer.
  const inPlayBody = (
    <>
      <PinPicker index={index.byKey} pinned={pins} onPin={togglePin} />
      {inPlay.length === 0 ? (
        <p className="faint run-hint">
          Nothing yet. [[Wiki links]] in this session's notes show up here automatically, or pin anything above.
        </p>
      ) : (
        KIND_ORDER.map((kind) => {
          const rows = inPlay.filter((r) => r.e.kind === kind)
          if (rows.length === 0) return null
          return (
            <div key={kind} className="run-play-group">
              <div className="sidebar-heading run-play-kind">{KIND_HEADING[kind]}</div>
              {rows.map(({ e, pinned, linked }) => (
                <div key={e.id} className="run-play-row">
                  <button className="run-play-main" onClick={() => setPeek({ kind: e.kind, id: e.id })} title="Peek">
                    <Icon name={KIND_ICON[e.kind]} size={16} />
                    <span className="run-play-text">
                      <span className="run-play-name">{e.name || '(untitled)'}</span>
                      {e.sub && <span className="run-play-sub faint">{e.sub}</span>}
                    </span>
                  </button>
                  {e.npc && (
                    <button className="btn ghost small" onClick={() => addToCombat(e.npc!)} title="Add to combat">
                      <Icon name="swords" size={14} />
                    </button>
                  )}
                  <button
                    className={`btn ghost small run-pin${pinned ? ' on' : ''}`}
                    onClick={() => togglePin(e.kind, e.id)}
                    title={pinned ? 'Unpin' : linked ? 'Pin (keeps it here across sessions)' : 'Pin'}
                  >
                    <Icon name="pin" size={14} color={pinned ? 'var(--accent)' : 'var(--text-dim)'} />
                  </button>
                </div>
              ))}
            </div>
          )
        })
      )}
    </>
  )
  const inPlayEl = (
    <>
      <div className="run-col-heading">In play</div>
      {inPlayBody}
    </>
  )

  // Desktop and tablet: the same sections as tabs in the studio's docked panel (or its drawer).
  const deskTabs = [
    {
      id: 'run-combat',
      label: 'Combat',
      icon: 'swords' as const,
      content: (ctx: RunStudioCtx) => (
        <InitiativeList combat={combat} selectedId={ctx.selectedCombatantId} onSelect={ctx.selectCombatants} colorOf={ctx.colorOf} />
      ),
    },
    {
      id: 'run-notes',
      label: 'Notes',
      icon: 'notes' as const,
      content: session ? (
        <RunSessionNotes key={session.id} session={session} onWikiLink={peekByName} />
      ) : (
        <div className="empty">
          <p>No sessions yet in this campaign.</p>
          <button className="btn primary" onClick={newSession}>Start a session</button>
        </div>
      ),
    },
    { id: 'run-handouts', label: 'Handouts', icon: 'image' as const, content: <RunHandouts campaignId={campaignId} /> },
    { id: 'run-dice', label: 'Dice', icon: 'dice' as const, content: <DicePanel compact /> },
  ]
  const deskKit = {
    tabs: deskTabs,
    play: { count: inPlay.length, content: inPlayBody },
    topMid: <RunTimer sessionId={session?.id ?? null} />,
    diceTabId: 'run-dice',
    mapOverlay: <VoiceRoster campaignId={campaign.id} channelId={voice?.channelId} />,
    topStart: (
      <>
        <Link to={`/campaign/${campaign.id}`} className="bm-btn bm-sq" aria-label="Exit run mode" title="Exit run mode">
          <BmIcon name="back" />
        </Link>
        <span aria-hidden className="run-dot" style={{ background: campaign.color }} />
        <h1 className="mb-0 run-title">{campaign.name}</h1>
        <BmMenu
          label="Switch session"
          trigger={
            <>
              <span className="run-session-name">{session ? `${session.title} — ${formatDate(session.date)}` : 'No session'}</span>
              <BmIcon name="chevron-down" size={14} />
            </>
          }
        >
          {(close) => (
            <>
              {sessions.map((x) => (
                <button
                  key={x.id}
                  type="button"
                  role="menuitemradio"
                  aria-checked={x.id === session?.id}
                  className={`bm-item${x.id === session?.id ? ' on' : ''}`}
                  onClick={() => { setParams({ session: x.id }, { replace: true }); close() }}
                >
                  {x.title} — {formatDate(x.date)}
                </button>
              ))}
              {sessions.length > 0 && <div className="bm-menu-sep" />}
              <button type="button" role="menuitem" className="bm-item" onClick={() => { close(); newSession() }}>
                <BmIcon name="plus" size={16} /> New session
              </button>
            </>
          )}
        </BmMenu>
      </>
    ),
    topEnd: (
      <>
        <JoinVoiceButton channel={voice} />
        <LiveSessionControl
          campaign={campaign}
          voice={voiceVerified ? null : voice}
          session={session}
          onShowMap={(sceneId) => {
            setRequestedMap(sceneId)
            setCenter('map')
          }}
        />
      </>
    ),
  }

  const peekPanel = peek && peekEntity && world && (
    <SidePanel
      title={<><Icon name={KIND_ICON[peekEntity.kind]} size={16} style={{ verticalAlign: '-3px' }} /> {peekEntity.name || '(untitled)'}</>}
      onClose={() => setPeek(null)}
      footer={
        <>
          <button className="btn ghost" style={{ marginRight: 'auto' }} onClick={() => togglePin(peekEntity.kind, peekEntity.id)}>
            <Icon name="pin" size={14} /> {pins.includes(pinKey(peekEntity.kind, peekEntity.id)) ? 'Unpin' : 'Pin'}
          </button>
          {peekEntity.npc && (
            <button className="btn" onClick={() => addToCombat(peekEntity.npc!)}>
              <Icon name="swords" size={14} /> Add to combat
            </button>
          )}
          <Link className="btn" to={`/campaign/${campaignId}/${KIND_SECTION[peekEntity.kind]}?sel=${peekEntity.id}`}>
            <Icon name="external" size={14} /> Open page
          </Link>
        </>
      }
    >
      <Peek kind={peekEntity.kind} id={peekEntity.id} world={world} campaignId={campaignId} onWikiLink={peekByName} />
    </SidePanel>
  )

  // Desktop and tablet: the map is the page. One top bar, the map, one tabbed panel.
  if (!isPhone) {
    return (
      <div className="run-page run-studio">
        <LiveSceneKeeper campaign={campaign} />
      {/* Mirrors the combat to players and sets the DM-only reveal context (also mounted by CampaignLayout). */}
      <LiveCombatKeeper campaign={campaign} />
        <RunBattleMap
          campaign={campaign}
          sessionId={session?.id ?? null}
          requestedSceneId={requestedMap}
          runTabs={deskTabs}
          onBack={() => setCenter('notes')}
          desktop={deskKit}
        />
        {peekPanel}
        <TableRollToasts />
      </div>
    )
  }

  // Phone map: everything the DM runs the table with, as tabs in the map's one right drawer.
  const runTabs = [
    { id: 'run-combat', label: 'Combat', content: <RunCombat combat={combat} /> },
    { id: 'run-play', label: 'In play', content: inPlayEl },
    {
      id: 'run-notes',
      label: 'Notes',
      content: session ? <RunSessionNotes key={session.id} session={session} onWikiLink={peekByName} /> : <p className="faint">No sessions yet.</p>,
    },
    { id: 'run-handouts', label: 'Handouts', content: <RunHandouts campaignId={campaignId} /> },
    { id: 'run-dice', label: 'Dice', content: <DicePanel compact /> },
  ]

  return (
    <div className="run-page">
      <LiveSceneKeeper campaign={campaign} />
      {/* Mirrors the combat to players and sets the DM-only reveal context (also mounted by CampaignLayout). */}
      <LiveCombatKeeper campaign={campaign} />
      <div className="run-header">
        <span aria-hidden className="run-dot" style={{ background: campaign.color }} />
        <h1 className="mb-0 run-title">{campaign.name}</h1>
        <span className="run-badge"><Icon name="play" size={11} color="inherit" /> Run mode</span>
        {sessions.length > 0 && (
          <select
            className="select run-session-pick"
            value={session?.id ?? ''}
            onChange={(e) => setParams({ session: e.target.value }, { replace: true })}
            aria-label="Session"
          >
            {sessions.map((s) => (
              <option key={s.id} value={s.id}>{s.title} — {formatDate(s.date)}</option>
            ))}
          </select>
        )}
        <button className="btn ghost small" onClick={newSession}>
          <Icon name="plus" size={13} /> New session
        </button>
        <div style={{ flex: 1 }} />
        <JoinVoiceButton channel={voice} />
        <LiveSessionControl
          campaign={campaign}
          voice={voiceVerified ? null : voice}
          session={session}
          onShowMap={(sceneId) => {
            setRequestedMap(sceneId)
            setCenter('map')
          }}
        />
        <Link to={`/campaign/${campaign.id}`} className="btn ghost small">
          <Icon name="arrow-left" size={13} /> Exit run mode
        </Link>
      </div>

      <VoiceRoster campaignId={campaign.id} channelId={voice?.channelId} />

      <div className={`run-grid${center === 'map' ? ' map-mode' : ''}`}>
        {/* In play */}
        <aside className="run-col run-play">
          {inPlayEl}
        </aside>

        {/* Session notes, or the battle map */}
        <section className={`run-col run-notes${center === 'map' ? ' run-map' : ''}`}>
          <div className="seg-filter run-center-switch" role="tablist" aria-label="Center pane">
            <button role="tab" aria-selected={center === 'notes'} className={center === 'notes' ? 'active' : ''} onClick={() => setCenter('notes')}>
              <Icon name="file-text" size={14} style={{ verticalAlign: '-2px' }} /> Notes
            </button>
            <button role="tab" aria-selected={center === 'map'} className={center === 'map' ? 'active' : ''} onClick={() => setCenter('map')}>
              <Icon name="map" size={14} style={{ verticalAlign: '-2px' }} /> Battle Map
            </button>
          </div>
          {center === 'map' ? (
            <RunBattleMap
              campaign={campaign}
              sessionId={session?.id ?? null}
              requestedSceneId={requestedMap}
              runTabs={runTabs}
              onBack={() => setCenter('notes')}
            />
          ) : session ? (
            <RunSessionNotes key={session.id} session={session} onWikiLink={peekByName} />
          ) : (
            <div className="empty">
              <div className="big"><Icon name="file-text" size={40} strokeWidth={1.4} /></div>
              <p>No sessions yet in this campaign.</p>
              <button className="btn primary" onClick={newSession}>
                <Icon name="plus" size={15} color="inherit" /> Start a session
              </button>
            </div>
          )}
        </section>

        {/* Combat + dice */}
        <aside className="run-col run-tools">
          <RunCombat combat={combat} />
          <RunHandouts campaignId={campaignId} />
          <div className="card run-card">
            <div className="run-col-heading"><Icon name="dice" size={15} /> Dice</div>
            <DicePanel compact />
          </div>
        </aside>
      </div>

      {peekPanel}
      <TableRollToasts />
    </div>
  )
}

/** A tab's body; with no map there is no selection, so a list shows nothing selected. */
function renderTab(t: RunTab | undefined): ReactNode {
  if (!t) return null
  return typeof t.content === 'function' ? t.content({ selectedCombatantId: null, selectCombatants: () => {}, colorOf: () => null }) : t.content
}

/**
 * Run mode's battle map pane: pick a map, then the full DM editor (compact:
 * side panel starts closed). Full screen from here shows this session's notes.
 */
function RunBattleMap({
  campaign,
  sessionId,
  requestedSceneId,
  runTabs,
  onBack,
  desktop,
}: {
  campaign: Campaign
  sessionId: Id | null
  /** Switch to this map when it changes (set by the live-session offer). */
  requestedSceneId?: Id | null
  /** The phone map's drawer sections, and the way back to the Notes page. */
  runTabs: RunTab[]
  onBack: () => void
  /** Desktop and tablet: the docked-panel kit (top bar parts, In play flyout, tabs with icons). */
  desktop?: Omit<NonNullable<ComponentProps<typeof SceneEditor>['runKit']>, 'onBack' | 'docked'>
}) {
  const isPhone = useIsPhone()
  const [emptyTab, setEmptyTab] = useState(0)
  const scenes = useLiveQuery(
    () => db.scenes.where('campaignId').equals(campaign.id).reverse().sortBy('updatedAt'),
    [campaign.id],
  )
  const pickKey = `codex.runMap.${campaign.id}`
  const [picked, setPickedState] = useState<Id | null>(() => {
    try { return localStorage.getItem(pickKey) } catch { return null }
  })
  const setPicked = (id: Id | null) => {
    if (id) carryTo(id)
    setPickedState(id)
    try { if (id) localStorage.setItem(pickKey, id); else localStorage.removeItem(pickKey) } catch { /* ignore */ }
  }
  useEffect(() => {
    if (requestedSceneId) setPicked(requestedSceneId)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [requestedSceneId])
  // A map just copied from My maps: shown at once, before the list above has reloaded with it.
  const [added, setAdded] = useState<Scene | null>(null)
  useEffect(() => {
    if (added && scenes?.some((s) => s.id === added.id)) setAdded(null)
  }, [added, scenes])
  const scene = scenes?.find((s) => s.id === picked) ?? (added && added.id === picked ? added : scenes?.[0] ?? null)
  // Changing maps from full screen stays in full screen (T-234): setPicked carries it over.
  const fullScreen = useKeepFullScreen(scene?.id)
  const { carryTo } = fullScreen
  // The side panel stays as it was when the map changes (T-238).
  const panels = useKeptStore()
  // With no map picked yet, hold on to the one on screen: the list is newest first, so a new
  // map would otherwise take over before it is picked, and drop out of full screen.
  useEffect(() => {
    if (!picked && scene) setPickedState(scene.id)
  }, [picked, scene])
  const showNew = (s: Scene) => {
    setAdded(s)
    setPicked(s.id)
  }
  const myMaps = useFromMyMaps(campaign.id, showNew)
  if (!scenes) return null

  const newScene = async () => showNew(await createScene(campaign.id, { name: `Battle Map ${scenes.length + 1}` }))

  const fromMyMapsButton = myMaps.open && (
    <button className="btn" style={{ marginLeft: 8 }} onClick={() => myMaps.open?.()}>
      <Icon name="image" size={15} /> From My maps
    </button>
  )

  // Desktop with no map yet: keep the top bar and the tabs, and offer a new map in the middle.
  if (!scene && desktop) {
    return (
      <div className="run-empty-studio">
        <header className="bm-top bm-top-run" data-testid="run-top">
          {desktop.topStart}
          <span className="bm-spacer" />
          {desktop.topEnd}
        </header>
        <div className="run-empty-body">
          <div className="empty">
            <p>No battle maps in this campaign yet.</p>
            <button className="btn primary" onClick={newScene}>
              <Icon name="plus" size={15} color="inherit" /> New battle map
            </button>
            {fromMyMapsButton}
          </div>
          <aside className="bm-insp bm-insp-docked" aria-label="Run panel">
            <div className="bm-insp-hd">
              <div className="bm-tabs" role="tablist" aria-label="Run sections">
                {desktop.tabs.map((t, i) => (
                  <button key={t.id} type="button" role="tab" aria-selected={emptyTab === i} aria-label={t.label} title={t.label} className={`${emptyTab === i ? 'on' : ''} has-icon`} onClick={() => setEmptyTab(i)}>
                    {t.icon && <BmIcon name={t.icon} size={16} />}
                    <span className="bm-tab-label">{t.label}</span>
                  </button>
                ))}
              </div>
            </div>
            <div className="bm-insp-body">{renderTab(desktop.tabs[emptyTab])}</div>
          </aside>
        </div>
        {myMaps.panel}
      </div>
    )
  }

  if (!scene) {
    return (
      <div className="empty">
        <div className="big"><Icon name="map" size={40} strokeWidth={1.4} /></div>
        <p>No battle maps in this campaign yet.</p>
        <button
          className="btn primary"
          onClick={async () => setPicked((await createScene(campaign.id, { name: 'Battle Map 1' })).id)}
        >
          <Icon name="plus" size={15} color="inherit" /> New battle map
        </button>
        {fromMyMapsButton}
        {myMaps.panel}
      </div>
    )
  }

  return (
    <>
      {!isPhone && !desktop && scenes.length > 1 && (
        <select
          className="select run-map-pick"
          value={scene.id}
          onChange={(e) => setPicked(e.target.value)}
          aria-label="Battle map"
        >
          {scenes.map((s) => (
            <option key={s.id} value={s.id}>{s.name}</option>
          ))}
        </select>
      )}
      <SceneEditor
        key={scene.id}
        campaign={campaign}
        scene={scene}
        onDeleted={() => setPicked(null)}
        notesSessionId={sessionId}
        compact={!desktop}
        onFromMyMaps={myMaps.open}
        fullScreen={fullScreen}
        panels={panels}
        {...(desktop
          ? {
              // Desktop and tablet: the studio with its panel docked (a drawer on a tablet).
              studio: true,
              runKit: { ...desktop, onBack, docked: true },
              scenes,
              onSelectScene: setPicked,
              onNewScene: newScene,
            }
          : isPhone
          ? {
              // A phone gets the full screen studio, with Run mode's sections in its drawer.
              studio: true,
              runKit: { tabs: runTabs, onBack },
              scenes,
              onSelectScene: setPicked,
              onNewScene: newScene,
            }
          : {})}
      />
      {myMaps.panel}
    </>
  )
}

/** The session's DM notes (prep, on top — what you read mid-session) and the
 *  player-facing notes (the log of what happened). Autosaves like the editor. */
export function RunSessionNotes({ session, onWikiLink }: { session: Session; onWikiLink: (t: string) => void }) {
  type Draft = { notes: string; dmNotes: string }
  const draftKey = `run-notes:${session.id}`
  // Newer text from an editor that just unmounted (tab switch, full screen) may still be
  // on its way to the database; start from it instead of the older saved copy.
  const start = useRef(getDraft<Draft>(draftKey))
  const [notes, setNotes] = useState(start.current?.notes ?? session.notes)
  const [dmNotes, setDmNotes] = useState(start.current?.dmNotes ?? session.dmNotes)
  const [status, setStatus] = useState<SaveState>('saved')
  const [logEditor, setLogEditor] = useState<Editor | null>(null)
  const combat = useCombatState()
  const saved = useRef<Draft>(start.current ? { notes: '\u0000', dmNotes: '\u0000' } : { notes: session.notes, dmNotes: session.dmNotes })
  const latest = useRef<Draft>({ notes, dmNotes })
  latest.current = { notes, dmNotes }
  const mounted = useRef(true)

  // Writes the latest text. Safe to call from the debounce and from unmount.
  async function flush() {
    const d = latest.current
    if (d.notes === saved.current.notes && d.dmNotes === saved.current.dmNotes) return
    try {
      await updateSession(session.id, { notes: d.notes, dmNotes: d.dmNotes })
      saved.current = d
      clearDraft(draftKey, d)
    } finally {
      if (mounted.current && latest.current.notes === d.notes && latest.current.dmNotes === d.dmNotes) setStatus('saved')
    }
  }

  useEffect(() => {
    if (notes === saved.current.notes && dmNotes === saved.current.dmNotes) return
    setDraft(draftKey, latest.current)
    setStatus('saving')
    const t = setTimeout(() => { void flush() }, 500)
    return () => clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [notes, dmNotes, session.id])

  // Switching tabs or leaving full screen unmounts this editor: write what's pending now.
  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
      void flush()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Quick insert: a bold "Round 3 · 8:42 PM — " marker at the caret in the session log.
  function stamp() {
    if (!logEditor) return
    const time = new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
    const label = combat.active ? `Round ${combat.round} · ${time}` : time
    logEditor.chain().focus().insertContent([
      { type: 'text', text: label, marks: [{ type: 'bold' }] },
      { type: 'text', text: ' — ' },
    ]).run()
  }

  return (
    <div className="notes-editor">
      <div className="run-session-title">
        <h2 className="mb-0">{session.title}</h2>
        <span className="faint">{formatDate(session.date)}</span>
        <Link to={`/campaign/${session.campaignId}/sessions?sel=${session.id}`} className="btn ghost small" style={{ marginLeft: 'auto' }}>
          <Icon name="pencil" size={13} /> Edit details
        </Link>
      </div>
      <RichTextEditor
        campaignId={session.campaignId}
        value={dmNotes}
        onChange={setDmNotes}
        label={<><Icon name="lock" size={13} style={{ verticalAlign: '-2px' }} /> DM notes</>}
        placeholder="Your prep: hooks, secrets, what the villain does next…"
        minHeight={160}
        onWikiLink={onWikiLink}
        demoEditable
      />
      <RichTextEditor
        campaignId={session.campaignId}
        value={notes}
        onChange={setNotes}
        label="Session notes"
        placeholder="Log what happens as you play. [[Wiki links]] pop into the In play list."
        minHeight={220}
        revealNeedsConfirm={session.sharedWithPlayers === true}
        onWikiLink={onWikiLink}
        demoEditable
        onEditor={setLogEditor}
      />
      <div className="notes-foot">
        <button type="button" className="btn ghost small" data-testid="notes-stamp" onClick={stamp} disabled={!logEditor}
          title={combat.active ? 'Insert the current round and time at the caret' : 'Insert the current time at the caret'}>
          <Icon name="clock" size={13} /> {combat.active ? `Round ${combat.round} · time` : 'Time'}
        </button>
        <NotesSaveStatus state={status} />
      </div>
      <div className="faint" style={{ fontSize: 12 }}>Autosaves as you type. Type [[Name]] to link an NPC or place; click a link to peek at it without leaving.</div>
    </div>
  )
}

/** Search box that pins any NPC/location/item/note to the In play list. */
function PinPicker({
  index,
  pinned,
  onPin,
}: {
  index: Map<string, PlayEntity>
  pinned: string[]
  onPin: (kind: PeekKind, id: Id) => void
}) {
  const [q, setQ] = useState('')
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', onDown)
    return () => document.removeEventListener('mousedown', onDown)
  }, [open])

  const term = q.trim().toLowerCase()
  const results = term
    ? [...index.entries()]
        .filter(([k, e]) => !pinned.includes(k) && e.name.toLowerCase().includes(term))
        .slice(0, 8)
        .map(([, e]) => e)
    : []

  return (
    <div className="run-pinpick" ref={ref}>
      <input
        className="input"
        placeholder="Pin an NPC, place, item…"
        value={q}
        onChange={(e) => { setQ(e.target.value); setOpen(true) }}
        onFocus={() => setOpen(true)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && results[0]) { onPin(results[0].kind, results[0].id); setQ('') }
          if (e.key === 'Escape') setOpen(false)
        }}
      />
      {open && term && (
        <div className="run-pinpick-pop">
          {results.length === 0 ? (
            <div className="faint" style={{ padding: '6px 8px', fontSize: 13 }}>No matches.</div>
          ) : (
            results.map((e) => (
              <button key={e.id} className="run-pinpick-opt" onClick={() => { onPin(e.kind, e.id); setQ('') }}>
                <Icon name={KIND_ICON[e.kind]} size={14} style={{ verticalAlign: '-2px' }} /> {e.name}
                {e.sub && <span className="faint" style={{ fontSize: 'var(--t-small, 11px)' }}> · {e.sub}</span>}
              </button>
            ))
          )}
        </div>
      )}
    </div>
  )
}

/** DM control to broadcast a live session so players can join (or end it).
 *  Prep happens in Run mode privately until the DM explicitly starts it. */
function LiveSessionControl({
  campaign,
  voice,
  session,
  onShowMap,
}: {
  campaign: Campaign
  /** The old-style channel to forward to players. A verified link isn't
   *  forwarded: they read it from discord_links. */
  voice: DiscordChannelRef | null
  session: Session | null
  /** Called after a map is shown from the offer, to open it in Run mode. */
  onShowMap: (sceneId: Id) => void
}) {
  const campaignId = campaign.id
  const { user } = useAuth()
  const liveState = useLiveSessionState(campaignId)
  const live = liveState.live
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  // After starting: offer to put a battle map in front of players too.
  const scenes = useLiveQuery(
    () => db.scenes.where('campaignId').equals(campaignId).reverse().sortBy('updatedAt'),
    [campaignId],
  )
  const [offer, setOffer] = useState(false)
  const [offerScene, setOfferScene] = useState<Id | ''>('')
  const [showing, setShowing] = useState(false)
  if (!user) return null

  async function openOffer() {
    if (!scenes || scenes.length === 0) return
    // Nothing to offer if a map is already in front of players.
    if (await getLiveScene(campaignId)) return
    let last: string | null = null
    try { last = localStorage.getItem(`codex.runMap.${campaignId}`) } catch { /* ignore */ }
    setOfferScene(scenes.find((s) => s.id === last)?.id ?? scenes[0].id)
    setOffer(true)
  }
  async function showMap() {
    const scene = scenes?.find((s) => s.id === offerScene)
    if (!scene || !user) return
    setShowing(true); setErr(null)
    try {
      await showSceneToPlayers(campaign, scene, user.id)
      setOffer(false)
      onShowMap(scene.id)
    } catch {
      setErr('Couldn’t show the map — check connection.')
    } finally { setShowing(false) }
  }

  async function start() {
    setBusy(true); setErr(null)
    try {
      await startLiveSession(campaignId, {
        sessionId: session?.id ?? null,
        title: session?.title || 'Session',
        sessionDate: session?.date || '',
        discordVoice: voice ? `${voice.guildId}/${voice.channelId}` : null,
      })
      await openOffer()
    } catch {
      setErr('Enable sync / invite players first.')
    } finally { setBusy(false) }
  }
  async function end() {
    setBusy(true); setErr(null)
    try {
      // The battle map is part of the session: take it down with it. A failure
      // there mustn't stop the session ending (players leave the session page,
      // so a stranded map row isn't visible to them).
      try { await stopLiveScene(campaignId) } catch { /* ended anyway */ }
      await endLiveSession(campaignId)
      setOffer(false)
    } catch {
      setErr('Couldn’t end — check connection.')
    } finally { setBusy(false) }
  }

  return (
    <div className="run-live">
      {live ? (
        <>
          <span className="run-live-on"><span className="run-live-dot" /> Live</span>
          <button className="btn ghost small" disabled={busy} onClick={end} title="Ends the session and takes down any battle map players can see">End session</button>
        </>
      ) : liveState.error ? (
        // Never offer "Start" when we can't tell: the session may still be running (T-177).
        <>
          <span className="faint" role="status">Couldn’t check the live session.</span>
          <button className="btn ghost small" onClick={liveState.retry}>Retry</button>
        </>
      ) : !liveState.loaded ? (
        <span className="faint" role="status">Checking live session…</span>
      ) : (
        <button className="btn small primary" disabled={busy} onClick={start} title="Let players join and see the handouts and battle map you show">
          <Icon name="play" size={13} color="inherit" /> {busy ? 'Starting…' : 'Start live session'}
        </button>
      )}
      {err && <span style={{ color: 'var(--danger)', fontSize: 12 }}>{err}</span>}
      {offer && live && scenes && scenes.length > 0 && (
        <div className="run-live-offer" role="dialog" aria-label="Show a battle map">
          <div className="run-live-offer-title"><Icon name="map" size={15} /> Show a battle map too?</div>
          <p className="faint">Players will see it live in their session’s Tabletop.</p>
          {scenes.length > 1 && (
            <select className="select" value={offerScene} onChange={(e) => setOfferScene(e.target.value)} aria-label="Battle map">
              {scenes.map((s) => (
                <option key={s.id} value={s.id}>{s.name}</option>
              ))}
            </select>
          )}
          <div className="row" style={{ gap: 8, justifyContent: 'flex-end' }}>
            <button className="btn ghost small" onClick={() => setOffer(false)}>Not now</button>
            <button className="btn primary small" disabled={showing} onClick={showMap}>
              {showing ? 'Showing…' : scenes.length === 1 ? `Show “${scenes[0].name}”` : 'Show map'}
            </button>
          </div>
        </div>
      )}
    </div>
  )
}

/** Compact tracker for the right column — same combat as the full page. */
function RunCombat({ combat }: { combat: ReturnType<typeof useCombat> }) {
  const { state, activeId } = combat
  const [adding, setAdding] = useState(false)
  const n = state.combatants.length
  return (
    <div className="card run-card">
      <div className="run-col-heading row between" style={{ alignItems: 'center' }}>
        <span><Icon name="swords" size={15} /> Combat</span>
        <Link to="/tools/combat" className="btn ghost small" title="Open the full tracker">
          Full tracker <Icon name="chevron-right" size={13} />
        </Link>
      </div>

      <div className="run-combat-bar">
        {state.active ? (
          <>
            <span className="run-round">Round <strong>{state.round}</strong></span>
            <button className="btn ghost small" onClick={() => combat.step(-1)} title="Previous turn">
              <Icon name="chevron-left" size={15} />
            </button>
            <button className="btn primary small" onClick={() => combat.step(1)} title="Next turn">
              Next <Icon name="chevron-right" size={14} color="inherit" />
            </button>
          </>
        ) : (
          <button className="btn primary small" onClick={combat.start} disabled={n === 0}>Start combat</button>
        )}
        <div style={{ flex: 1 }} />
        <button className="btn ghost small" onClick={combat.rollAll} disabled={n === 0} title="Roll initiative for everyone">
          <Icon name="dice" size={14} />
        </button>
        <button className="btn ghost small" onClick={combat.sortNow} disabled={n === 0} title="Re-sort by initiative">Sort</button>
        {(n > 0 || state.active) && (
          <button className="btn ghost small danger" onClick={combat.end}>End</button>
        )}
      </div>
      <PlayerSharingBar combat={combat} />

      {n === 0 ? (
        <p className="faint run-hint">No combatants. Use <Icon name="swords" size={12} /> on an NPC in play, or add one below.</p>
      ) : (
        <div className="combat-list compact">
          {state.combatants.map((c, i) => (
            <CombatantRow
              key={c.id}
              c={c}
              index={i}
              active={c.id === activeId}
              onPatch={(p) => combat.patch(c.id, p)}
              onDamage={(amt) => combat.adjustHp(c.id, -amt)}
              onHeal={(amt) => combat.adjustHp(c.id, amt)}
              onRemove={() => combat.removeCombatant(c.id)}
              onHide={(h) => combat.setHiddenFromPlayers(c.id, h)}
            />
          ))}
        </div>
      )}

      {adding ? (
        <div style={{ marginTop: 10 }}>
          <AddCustom onAdd={(row) => combat.addCombatants([row])} />
          <button className="btn ghost small" style={{ marginTop: 6 }} onClick={() => setAdding(false)}>Done adding</button>
        </div>
      ) : (
        <button className="btn ghost small" style={{ marginTop: 10 }} onClick={() => setAdding(true)}>
          <Icon name="plus" size={13} /> Add combatant
        </button>
      )}
    </div>
  )
}

/** Read-only quick view of an entity, for glancing at mid-session. */
export function Peek({
  kind,
  id,
  world,
  campaignId,
  onWikiLink,
}: {
  kind: PeekKind
  id: Id
  world: { npcs: NPC[]; locations: Location[]; items: Item[]; notes: Note[] }
  campaignId: Id
  onWikiLink: (t: string) => void
}) {
  const prose = (html: string) =>
    isRichTextEmpty(html) ? null : (
      <RichTextEditor campaignId={campaignId} value={html} editable={false} onWikiLink={onWikiLink} />
    )

  if (kind === 'npc') {
    const n = world.npcs.find((x) => x.id === id)
    if (!n) return null
    const home = n.locationId ? world.locations.find((l) => l.id === n.locationId) : undefined
    const sb = n.statBlockData
    return (
      <div className="run-peek">
        <div className="row" style={{ gap: 14, alignItems: 'flex-start' }}>
          <Portrait imageId={n.imageId} />
          <div className="run-peek-facts">
            {n.role && <div><span className="faint">Role</span> {n.role}</div>}
            {n.race && <div><span className="faint">Ancestry</span> {n.race}</div>}
            <div><span className="faint">Disposition</span> {n.disposition}</div>
            {home && (
              <div>
                <span className="faint">Found in</span>{' '}
                <button className="linklike" onClick={() => onWikiLink(home.name)}>{home.name}</button>
              </div>
            )}
            {sb && (
              <div>
                <span className="faint">HP</span> {parseLeadingInt(sb.hp) ?? '—'} · <span className="faint">AC</span> {parseLeadingInt(sb.ac) ?? '—'}
              </div>
            )}
          </div>
        </div>
        {prose(n.description)}
        {sb && <StatBlockView name={n.name} block={sb} showReferences />}
        {prose(n.statBlock)}
      </div>
    )
  }
  if (kind === 'location') {
    const l = world.locations.find((x) => x.id === id)
    if (!l) return null
    const parent = l.parentLocationId ? world.locations.find((x) => x.id === l.parentLocationId) : undefined
    const ruler = l.rulerNpcId ? world.npcs.find((x) => x.id === l.rulerNpcId) : undefined
    const here = world.npcs.filter((x) => x.locationId === l.id)
    return (
      <div className="run-peek">
        <Portrait imageId={l.imageId} wide />
        <div className="run-peek-facts">
          <div><span className="faint">Type</span> {l.type}</div>
          {parent && (
            <div><span className="faint">Within</span> <button className="linklike" onClick={() => onWikiLink(parent.name)}>{parent.name}</button></div>
          )}
          {ruler && (
            <div><span className="faint">Ruler</span> <button className="linklike" onClick={() => onWikiLink(ruler.name)}>{ruler.name}</button></div>
          )}
          {l.population && <div><span className="faint">Population</span> {l.population}</div>}
          {here.length > 0 && (
            <div>
              <span className="faint">NPCs here</span>{' '}
              {here.map((x, i) => (
                <span key={x.id}>
                  {i > 0 && ', '}
                  <button className="linklike" onClick={() => onWikiLink(x.name)}>{x.name}</button>
                </span>
              ))}
            </div>
          )}
        </div>
        {prose(l.description)}
      </div>
    )
  }
  if (kind === 'item') {
    const it = world.items.find((x) => x.id === id)
    if (!it) return null
    return (
      <div className="run-peek">
        <Portrait imageId={it.imageId} />
        <div className="run-peek-facts">
          <div><span className="faint">Rarity</span> {it.rarity}{it.attunement ? ' (requires attunement)' : ''}</div>
          {it.category && <div><span className="faint">Type</span> {it.category}</div>}
          {it.value && <div><span className="faint">Value</span> {it.value}</div>}
        </div>
        {prose(it.description)}
      </div>
    )
  }
  const note = world.notes.find((x) => x.id === id)
  if (!note) return null
  return <div className="run-peek">{prose(note.body) ?? <p className="faint">This note is empty.</p>}</div>
}

function Portrait({ imageId, wide = false }: { imageId: Id | null | undefined; wide?: boolean }) {
  const image = useLiveQuery(() => (imageId ? db.images.get(imageId) : undefined), [imageId])
  if (!image) return null
  return <img className={`run-portrait${wide ? ' wide' : ''}`} src={image.dataUrl} alt={image.name} />
}
