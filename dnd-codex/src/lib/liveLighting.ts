import type { SceneFog, SceneGrid, SceneLightSource, SceneToken, SceneWall, SceneWallDoor, TokenLight, TokenVision } from '../db/types'
import { glowsOf, type Glow } from './light.ts'
import { isPartyToken, mapBounds, partySight, sightBlockers, viewersOf, type Seg } from './sight.ts'

// What players get for dynamic lighting (T-249), and what their device makes of it. The DM's
// device filters here: walls and lights only where the party has explored, as bare geometry
// with no ids, a secret door as one more piece of wall.

export interface LiveLighting {
  /** The map this belongs to, so a stale row is never drawn over another map. */
  sceneId: string
  /** Line pieces that stop sight, [ax, ay, bx, by] in cells. */
  walls: Seg[]
  lights: Glow[]
}

const EDGE = 0.05

/** True if the point is in, or on the edge of, an explored square. */
function touches(seen: Set<string>, x: number, y: number): boolean {
  for (const c of [Math.floor(x - EDGE), Math.floor(x + EDGE)])
    for (const r of [Math.floor(y - EDGE), Math.floor(y + EDGE)]) if (seen.has(`${c},${r}`)) return true
  return false
}

/** The stretches of a wall that run through or along explored squares. */
export function clipToExplored([ax, ay, bx, by]: Seg, seen: Set<string>): Seg[] {
  const cuts = [0, 1]
  for (const [from, to] of [[ax, bx], [ay, by]]) {
    if (from === to) continue
    for (let v = Math.ceil(Math.min(from, to)); v <= Math.floor(Math.max(from, to)); v++) {
      const t = (v - from) / (to - from)
      if (t > 0 && t < 1) cuts.push(t)
    }
  }
  cuts.sort((a, b) => a - b)
  const at = (t: number) => [Math.round((ax + (bx - ax) * t) * 1000) / 1000, Math.round((ay + (by - ay) * t) * 1000) / 1000] as const
  const out: Seg[] = []
  let start: number | null = null
  for (let i = 0; i < cuts.length; i++) {
    const next = cuts[i + 1]
    const mid = next === undefined ? null : (cuts[i] + next) / 2
    const keep = mid !== null && touches(seen, ax + (bx - ax) * mid, ay + (by - ay) * mid)
    if (keep && start === null) start = cuts[i]
    if (!keep && start !== null) {
      out.push([...at(start), ...at(cuts[i])])
      start = null
    }
  }
  return out
}

export interface LightingSource {
  sceneId: string
  grid: SceneGrid
  fog?: SceneFog | null
  walls?: SceneWall[]
  wallDoors?: SceneWallDoor[]
  lights?: SceneLightSource[]
}

/** The lighting sent to players, or null with dynamic lighting off. */
export function liveLightingOf(s: LightingSource): LiveLighting | null {
  if (!s.grid.lighting) return null
  // Without fog the DM is showing the whole map, so all of it counts as explored.
  const seen = s.fog?.enabled ? new Set(s.fog.revealed) : null
  const blockers = sightBlockers(s.walls ?? [], s.wallDoors ?? [])
  return {
    sceneId: s.sceneId,
    walls: seen ? blockers.flatMap((w) => clipToExplored(w, seen)) : blockers,
    lights: (s.lights ?? [])
      .filter((l) => l.on === true && (!seen || [-1, 0, 1].some((dc) => [-1, 0, 1].some((dr) => seen.has(`${Math.floor(l.col) + dc},${Math.floor(l.row) + dr}`)))))
      .map(({ col, row, brightFt, dimFt, color, kind, flicker }) => ({ col, row, brightFt, dimFt, ...(color ? { color } : {}), ...(kind ? { kind } : {}), ...(flicker ? { flicker } : {}) })),
  }
}

const SENSE_KEYS = ['sees', 'sightFt', 'darkvisionFt', 'blindsightFt', 'truesightFt', 'devilsSightFt', 'tremorsenseFt'] as const

/** The light and senses that travel with a token. Senses go for party tokens only. */
export function liveTokenLighting(t: SceneToken, grid: SceneGrid): { light?: TokenLight; vision?: TokenVision } {
  if (!grid.lighting) return {}
  const light = t.light ? { brightFt: t.light.brightFt, dimFt: t.light.dimFt, ...(t.light.color ? { color: t.light.color } : {}), ...(t.light.flicker ? { flicker: true } : {}) } : undefined
  const vision = isPartyToken(t)
    ? (Object.fromEntries(SENSE_KEYS.filter((k) => t.vision?.[k] !== undefined).map((k) => [k, t.vision![k]])) as TokenVision)
    : undefined
  return { ...(light ? { light } : {}), ...(vision ? { vision } : {}) }
}

/**
 * A player's own picture: the layer to draw and which tokens they can see. They look out of
 * their own tokens, or out of the whole party when they have none.
 */
export function playerLighting(
  scene: { grid: SceneGrid; width: number; height: number; fog?: SceneFog | null },
  lighting: LiveLighting,
  tokens: SceneToken[],
  ownIds: Set<string>,
) {
  const party = tokens.filter((t) => t.vision && t.vision.sees !== false)
  const mine = party.filter((t) => ownIds.has(t.id))
  const eyes = mine.length ? mine : party
  const lights: SceneLightSource[] = lighting.lights.map((l, i) => ({ ...l, id: String(i), on: true }))
  const sight = partySight({
    // Only the tokens looking count as party here; the others just carry their lights.
    tokens: tokens.map((t) => ({ ...t, hidden: false, kind: undefined, controlledBy: eyes.includes(t) ? 'me' : null })),
    walls: lighting.walls.map(([ax, ay, bx, by], i) => ({ id: String(i), a: [ax, ay], b: [bx, by] })),
    wallDoors: [],
    lights,
    grid: scene.grid,
    width: scene.width,
    height: scene.height,
  })
  const inSight = (t: SceneToken) => {
    for (let dc = 0; dc < t.size; dc++) for (let dr = 0; dr < t.size; dr++) if (sight.has(`${t.col + dc},${t.row + dr}`)) return true
    return false
  }
  return {
    visible: tokens.filter((t) => !!t.vision || ownIds.has(t.id) || inSight(t)),
    layer: {
      segments: lighting.walls,
      bounds: mapBounds(scene.grid, scene.width, scene.height),
      glows: glowsOf(lights, tokens),
      viewers: viewersOf(eyes),
      fogOn: !!scene.fog?.enabled,
    },
  }
}
