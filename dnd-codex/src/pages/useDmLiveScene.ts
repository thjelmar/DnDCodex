import { useEffect, useRef, useState, useMemo } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db/db'
import { supabase } from '../lib/supabase'
import { useAuth } from '../auth/AuthProvider'
import { enableCampaignSharing, getCampaignMembers, type Member } from '../auth/cloud'
import {
  deleteLiveTokens,
  stopLiveScene,
  upsertLiveScene,
  upsertLiveTokens,
  useLiveScene,
  type LiveScene,
  type LiveToken,
} from '../auth/liveScene'
import { gridForTable } from '../lib/motion'
import { shouldFollowDoor, transitionFor, type DoorArrival, type LiveTransition } from '../lib/liveDoor'
import { deleteMapImage, mapObjectPath, uploadMapImage } from '../lib/mapStorage'
import { makeThumbnail } from '../lib/image'
import { useLiveSession } from '../lib/useLiveSession'
import { playerVisibleTokens } from '../lib/tabletop'
import { tokenCombat } from '../lib/tokenCombat'
import { activeIds, getCombat, type CombatState } from '../lib/combat'
import { isDemo, notifyDemoBlocked } from '../lib/demo'
import { hasTerrain } from '../lib/terrain'
import { withNpcImage } from '../lib/npcTokenArt'
import { liveDoorsOf } from '../lib/liveDoors'
import { exploredOf, liveLightingOf, liveTokenLighting } from '../lib/liveLighting'
import { addSeen, sightFor } from '../lib/sight'
import { sensedTokens } from '../lib/useSensed'
import { liveDrawingsOf } from '../lib/drawings'
import type { Campaign, Id, Scene, SceneFog, SceneDrawing, SceneGrid, SceneLightSource, SceneTemplate, SceneToken, SceneWall, SceneWallDoor } from '../db/types'

// The DM half of live battle maps. While the edited map is the one being shown
// to players, every (debounced) change is mirrored to the cloud: the scene row,
// the map image when it changes, and a DIFF of the visible tokens (hidden tokens
// are removed from the cloud, never sent). Player moves on their own tokens come
// back over Realtime and are applied to the DM's local draft.

export interface Draft {
  sceneId: Id
  name: string
  grid: SceneGrid
  width: number
  height: number
  imageId: Id | null
  tokens: SceneToken[]
  fog: SceneFog | null
  templates: SceneTemplate[] | null
  /** Drawn lines and shapes (T-268); covered ones are left out. */
  drawings?: SceneDrawing[]
  /** Wall doors: only animated, non-secret ones reach players (see liveDoorsOf). */
  wallDoors?: SceneWallDoor[]
  /** Never sent to players: only used to work out what they can see (automatic fog). */
  walls?: SceneWall[]
  /** The map's lights (dynamic lighting). */
  lights?: SceneLightSource[]
  /** A party token the DM is dragging, so sight follows the drag. */
  drag?: { id: Id; col: number; row: number } | null
  combat: CombatState
}

const PUSH_DELAY = 250
const PORTRAIT_PX = 96

/** A token's color on every screen: its controller's pick, else the DM's. */
function tokenColor(t: SceneToken, members: Member[]): string {
  return (t.controlledBy && members.find((m) => m.userId === t.controlledBy)?.color) || t.color
}

/** Small portrait thumbnail for a token image, memoized in `cache`. */
async function portraitFor(imageId: Id | null | undefined, cache: Map<string, string | null>): Promise<string | null> {
  if (!imageId) return null
  if (cache.has(imageId)) return cache.get(imageId)!
  const img = await db.images.get(imageId)
  const thumb = img ? (await makeThumbnail(img.dataUrl, PORTRAIT_PX)).dataUrl : null
  cache.set(imageId, thumb)
  return thumb
}

/** The tokens players get: visible ones only, in their controller's color.
 *  Under fog, a token standing entirely in covered cells is withheld too, so its
 *  position never leaks (the map is opaque there but tokens draw on top). */
async function toLiveTokens(
  tokens: SceneToken[],
  members: Member[],
  cache: Map<string, string | null>,
  fog: SceneFog | null,
  combat: CombatState,
  sight: Set<string> | null,
  grid: SceneGrid,
): Promise<LiveToken[]> {
  const acting = activeIds(combat)
  return Promise.all(
    playerVisibleTokens(tokens, fog, sight)
      .map(async (t) => {
        const linked = t.combatantId ? combat.combatants.find((c) => c.id === t.combatantId) : null
        return {
          id: t.id,
          label: t.label,
          color: tokenColor(t, members),
          col: t.col,
          row: t.row,
          size: t.size,
          portrait: await portraitFor(t.imageId, cache),
          icon: t.icon ?? null,
          shape: t.shape ?? null,
          controlledBy: t.controlledBy ?? null,
          combat: linked ? tokenCombat(t, linked, acting.has(linked.id) ? linked.id : null, true) : null,
          // Terrain markers and footprint are table information. The manual speed
          // goes only to a token a player controls, never for a monster.
          ...(t.terrain && hasTerrain(t.terrain) ? { terrain: t.terrain } : {}),
          ...(t.w != null ? { cellW: t.w } : {}),
          ...(t.h != null ? { cellH: t.h } : {}),
          ...(t.controlledBy && t.speedFt != null ? { speedFt: t.speedFt } : {}),
          ...liveTokenLighting(t, grid),
        }
      }),
  )
}

async function uploadMap(campaignId: Id, imageId: Id | null) {
  if (isDemo()) return
  if (!imageId) return
  const img = await db.images.get(imageId)
  if (!img) return
  // v1b maps are uploaded to Storage when added, so the object already exists —
  // don't re-upload (and this device may not even hold the base64). Otherwise
  // (a legacy base64 map being shared for the first time) upload it now.
  if (img.storagePath) return
  if (img.dataUrl) await uploadMapImage(campaignId, img.id, img.dataUrl)
}

/** The cells the party sees in this draft, counting a drag in progress. Null without automatic fog. */
export function draftSight(d: Omit<Draft, 'combat'>): Set<string> | null {
  const g = d.drag
  return sightFor(g ? { ...d, tokens: d.tokens.map((t) => (t.id === g.id ? { ...t, col: g.col, row: g.row } : t)) } : d, d.fog)
}

export function liveSceneOf(campaignId: Id, d: Draft, transition: LiveTransition | null = null): LiveScene {
  return {
    campaignId,
    sceneId: d.sceneId,
    name: d.name,
    width: d.width,
    height: d.height,
    grid: d.grid,
    mapImageId: d.imageId,
    mapPath: d.imageId ? mapObjectPath(campaignId, d.imageId) : null,
    fog: d.fog,
    templates: d.templates,
    drawings: liveDrawingsOf(d.drawings, d.fog),
    transition,
    doors: liveDoorsOf(d.wallDoors, exploredOf(d)?.seen),
    lighting: liveLightingOf(d),
  }
}

/**
 * Show a battle map to players without its editor open (e.g. from Run mode's
 * "Start live session" offer). Replaces whatever map was on show. If the map's
 * editor is opened later, it picks up from the cloud and keeps it in sync.
 */
export async function showSceneToPlayers(campaign: Campaign, scene: Scene, userId: string): Promise<void> {
  if (isDemo()) {
    notifyDemoBlocked()
    return
  }
  await enableCampaignSharing({ id: campaign.id, name: campaign.name }, userId)
  await stopLiveScene(campaign.id)
  const members = await getCampaignMembers(campaign.id)
  const draft: Draft = {
    sceneId: scene.id,
    name: scene.name,
    grid: scene.grid,
    width: scene.width,
    height: scene.height,
    imageId: scene.imageId,
    tokens: scene.tokens,
    fog: scene.fog ?? null,
    templates: scene.templates ?? null,
    drawings: scene.drawings,
    wallDoors: scene.wallDoors,
    walls: scene.walls,
    lights: scene.lights,
    combat: getCombat(),
  }
  draft.tokens = await sensedTokens(campaign.id, draft.tokens)
  const sight = draftSight(draft)
  if (draft.fog) draft.fog = addSeen(draft.fog, sight)
  await uploadMap(campaign.id, draft.imageId)
  draft.grid = gridForTable(draft.grid, campaign)
  await upsertLiveScene(liveSceneOf(campaign.id, draft))
  await upsertLiveTokens(campaign.id, await toLiveTokens(draft.tokens, members, new Map(), draft.fog, draft.combat, sight, draft.grid))
}

export function useDmLiveScene(
  campaign: Campaign,
  draft: Draft,
  applyRemoteMoves: (moves: { id: string; col: number; row: number }[]) => void,
  /** The door move that opened this map (T-219), if any. When the map the DM came from is
   *  the one on show, this map replaces it for players and the move is recorded. */
  arrival?: DoorArrival | null,
) {
  const { user } = useAuth()
  // The demo never touches the live backend (it runs on a throwaway DB and must
  // not reach Supabase). Forcing availability off hides every "show to players"
  // control and stops the background mirror from running.
  const available = !!supabase && !!user && !isDemo()
  const live = useLiveScene(available ? campaign.id : null)
  // Players see battle maps only inside a live session (Run mode → Start live
  // session), so showing needs one; ending the session takes the map down.
  const sessionLive = !!useLiveSession(available ? campaign.id : null)
  const isShowing = !!live.scene && live.scene.sceneId === draft.sceneId
  const otherShowing = !!live.scene && !isShowing

  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [members, setMembers] = useState<Member[]>([])

  // What the cloud currently holds (as last pushed or received), for diffing.
  const pushedTokens = useRef(new Map<string, LiveToken>())
  const pushedScene = useRef<string | null>(null)
  const pushedMapId = useRef<string | null | undefined>(undefined)
  // The door move recorded on the scene row while this map is the one on show. It rides
  // every scene push, so later edits keep it. Cleared by a plain show or stop.
  const transition = useRef<LiveTransition | null>(null)
  const followed = useRef<string | null>(null)
  const latest = useRef(draft)
  latest.current = draft
  const thumbs = useRef(new Map<string, string | null>())
  // Whether our diff state reflects the cloud. False after a reload while the
  // map is already on show: adopt the cloud first so we don't push stale
  // positions over moves players made meanwhile.
  const [seeded, setSeeded] = useState(false)

  // Members (for "Controlled by") and their colors, live: a player picking a
  // color repaints their tokens here and on every player's screen.
  const token = useAuth().session?.access_token ?? null
  useEffect(() => {
    if (!available || !supabase || !token) return
    let cancelled = false
    const load = () =>
      getCampaignMembers(campaign.id).then((m) => {
        if (!cancelled) setMembers(m.filter((x) => x.userId !== user?.id))
      })
    load()
    const channel = supabase
      // Unique per subscriber (see useLiveSession: repeated names collide).
      .channel(`members-${campaign.id}-${crypto.randomUUID().slice(0, 8)}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'campaign_members', filter: `campaign_id=eq.${campaign.id}` }, load)
      .subscribe()
    return () => {
      cancelled = true
      supabase!.removeChannel(channel)
    }
  }, [available, campaign.id, user?.id, token])

  /** A token's color on every screen: its controller's pick, else the DM's. */
  const colorFor = (t: SceneToken): string => tokenColor(t, members)

  const same = (a: LiveToken, b: LiveToken) =>
    a.label === b.label && a.color === b.color && a.col === b.col && a.row === b.row &&
    a.size === b.size && a.portrait === b.portrait && a.controlledBy === b.controlledBy &&
    a.icon === b.icon && a.shape === b.shape &&
    a.cellW === b.cellW && a.cellH === b.cellH && a.speedFt === b.speedFt &&
    JSON.stringify(a.terrain) === JSON.stringify(b.terrain) &&
    JSON.stringify([a.light, a.vision]) === JSON.stringify([b.light, b.vision]) &&
    JSON.stringify(a.combat) === JSON.stringify(b.combat)

  /**
   * Mirror the draft to the cloud, sending only what changed. What we send is
   * recorded BEFORE the network call, so our own Realtime echo (which can beat
   * the upsert's response) matches it and isn't mistaken for a player's move.
   * On failure the records are dropped so the next push resends.
   */
  const push = useRef(async (_d: Draft) => {})
  push.current = async (d: Draft) => {
    if (d.imageId !== pushedMapId.current) {
      const previous = pushedMapId.current
      pushedMapId.current = d.imageId
      try {
        await uploadMap(campaign.id, d.imageId)
        // Don't leave replaced map objects (up to a few MB each) in Storage.
        if (previous) await deleteMapImage(mapObjectPath(campaign.id, previous))
      } catch (e) {
        pushedMapId.current = previous
        throw e
      }
    }
    const scene = liveSceneOf(campaign.id, d, transition.current)
    const sceneKey = JSON.stringify(scene)
    if (sceneKey !== pushedScene.current) {
      pushedScene.current = sceneKey
      try {
        await upsertLiveScene(scene)
      } catch (e) {
        pushedScene.current = null
        throw e
      }
    }
    // T-131: a token with no image of its own wears its NPC's, but players get that
    // image only when the DM shares the NPC's portrait with them.
    const npcIds = new Set(d.tokens.map((t) => t.npcId).filter((x): x is string => !!x))
    const npcs = npcIds.size ? await db.npcs.bulkGet([...npcIds]) : []
    const npcById = new Map(npcs.filter((n): n is NonNullable<typeof n> => !!n).map((n) => [n.id, n]))
    const forPlayers = d.tokens.map((t) => withNpcImage(t, t.npcId ? npcById.get(t.npcId) : undefined, true))
    const next = await toLiveTokens(forPlayers, members, thumbs.current, d.fog, d.combat, draftSight(d), d.grid)
    const changed = next.filter((t) => {
      const prev = pushedTokens.current.get(t.id)
      return !prev || !same(prev, t)
    })
    const gone = [...pushedTokens.current.keys()].filter((id) => !next.some((t) => t.id === id))
    for (const t of changed) pushedTokens.current.set(t.id, t)
    for (const id of gone) pushedTokens.current.delete(id)
    try {
      await upsertLiveTokens(campaign.id, changed)
      await deleteLiveTokens(gone)
    } catch (e) {
      for (const t of changed) pushedTokens.current.delete(t.id)
      throw e
    }
  }

  // Pushes run one at a time, in order: overlapping pushes could land out of
  // order (older position wins) or upload the same map twice.
  const queue = useRef<Promise<void>>(Promise.resolve())
  const enqueuePush = (d: Draft) => {
    queue.current = queue.current
      .then(() => push.current(d))
      .catch((e) => setError(e instanceof Error ? e.message : 'Could not update the players’ map.'))
    return queue.current
  }

  // Debounced mirror while this map is the one on show. A push still waiting
  // on the debounce is flushed if the editor unmounts (switching panes/maps).
  const { sceneId, name, width, height, imageId, tokens, fog, templates, drawings, wallDoors, walls, lights, drag, combat } = draft
  // Players get the DM's "Reduce effects for everyone" inside the grid (T-250).
  const grid = useMemo(() => gridForTable(draft.grid, campaign), [draft.grid, campaign.reduceEffects]) // eslint-disable-line react-hooks/exhaustive-deps
  const pending = useRef<Draft | null>(null)
  // Changes to a linked NPC's image or sharing re-push the tokens that wear it.
  const npcArtKey = useLiveQuery(async () => {
    const ids = [...new Set(tokens.map((t) => t.npcId).filter((x): x is string => !!x))]
    const npcs = await db.npcs.bulkGet(ids)
    return npcs
      .map((n) => (n ? `${n.id}:${n.imageId ?? ''}:${n.sharedWithPlayers ? 1 : 0}:${(n.sharedSections ?? ['*']).join('+')}:${n.tokenIcon ?? ''}` : ''))
      .join('|')
  }, [tokens])
  useEffect(() => {
    if (!isShowing || !seeded) return
    const d = { sceneId, name, grid, width, height, imageId, tokens, fog, templates, drawings, wallDoors, walls, lights, drag, combat }
    pending.current = d
    const t = setTimeout(() => {
      pending.current = null
      enqueuePush(d)
    }, PUSH_DELAY)
    return () => clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isShowing, seeded, sceneId, name, grid, width, height, imageId, tokens, fog, templates, drawings, wallDoors, walls, lights, drag, combat, members, npcArtKey])
  useEffect(
    () => () => {
      if (pending.current) enqueuePush(pending.current)
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  )

  // Player moves: a controlled token whose cloud position differs from what we
  // last pushed was moved by its player. (Only players' RPC moves can do that;
  // the DM's own echoes match what was pushed.)
  useEffect(() => {
    if (!isShowing) {
      if (seeded) setSeeded(false)
      return
    }
    const moves: { id: string; col: number; row: number }[] = []
    if (!seeded) {
      for (const t of live.tokens) {
        pushedTokens.current.set(t.id, t)
        if (t.controlledBy) moves.push({ id: t.id, col: t.col, row: t.row })
      }
      pushedMapId.current = live.scene?.mapImageId ?? null
      pushedScene.current = null
      setSeeded(true)
      if (moves.length) applyRemoteMoves(moves)
      return
    }
    for (const t of live.tokens) {
      const prev = pushedTokens.current.get(t.id)
      if (!prev || !t.controlledBy) continue
      if (prev.col !== t.col || prev.row !== t.row) {
        pushedTokens.current.set(t.id, { ...prev, col: t.col, row: t.row })
        moves.push({ id: t.id, col: t.col, row: t.row })
      }
    }
    if (moves.length) applyRemoteMoves(moves)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isShowing, live.tokens])

  // T-219: the DM opened a door's map (or left it) while the map they came from was on
  // show. Swap the live scene to this map in one write, with the move recorded, and let
  // the diff below remove the old map's tokens. Nothing is cleared first, so players
  // never see an empty table in between. A map that was not on show stays private.
  useEffect(() => {
    if (!arrival || followed.current === arrival.id) return
    if (!available || !sessionLive || !user) return
    if (!shouldFollowDoor(arrival, live.scene?.sceneId, sceneId)) return
    followed.current = arrival.id
    ;(async () => {
      setBusy(true)
      setError(null)
      try {
        pushedTokens.current = new Map(live.tokens.map((t) => [t.id, t]))
        pushedScene.current = null
        // Leave the old map's Storage object alone: the DM may walk back to it.
        pushedMapId.current = undefined
        transition.current = transitionFor(arrival)
        await enqueuePush(latest.current)
        setSeeded(true)
        await live.refresh()
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Could not show the map to players.')
      } finally {
        setBusy(false)
      }
    })()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [arrival, available, sessionLive, user, live.scene?.sceneId, sceneId])

  async function show() {
    if (!user) return
    if (!sessionLive) {
      setError('Start a live session first, using the Run session button — players see battle maps during a session.')
      return
    }
    setBusy(true)
    setError(null)
    try {
      // Registers the campaign for sharing if it isn't yet (idempotent).
      await enableCampaignSharing({ id: campaign.id, name: campaign.name }, user.id)
      // Replace whatever map was on show: clear it, then push this one fresh.
      await stopLiveScene(campaign.id)
      transition.current = null
      pushedTokens.current.clear()
      pushedScene.current = null
      pushedMapId.current = undefined
      await enqueuePush(draft)
      setSeeded(true)
      await live.refresh()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not show the map to players.')
    } finally {
      setBusy(false)
    }
  }

  async function stop() {
    setBusy(true)
    setError(null)
    try {
      await stopLiveScene(campaign.id)
      transition.current = null
      pushedTokens.current.clear()
      pushedScene.current = null
      pushedMapId.current = undefined
      await live.refresh()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not stop showing the map.')
    } finally {
      setBusy(false)
    }
  }

  return { available, sessionLive, isShowing, otherShowing, otherName: live.scene?.name ?? '', busy, error, members, colorFor, show, stop }
}
