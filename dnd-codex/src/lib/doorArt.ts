import type { SceneDoorAnim, SceneWallDoor } from '../db/types'

// The geometry of an animated door picture (T-251). Pure code, so it can be tested without a
// browser. Everything is in grid cells from the map's top-left corner until `pictureMatrix`.

type Pt = [number, number]

/** One leaf of a door: the slice of the picture it shows, where it turns, and which way. */
export interface DoorLeaf {
  /** The part of the picture along the door, 0 to 1. */
  clip: [number, number]
  /** The hinge point in cells. */
  pivot: Pt
  /** 1 turns the leaf the way the file's direction says; -1 turns it the other way (the second leaf of a double door). */
  sign: 1 | -1
}

const dist = (p: Pt, q: Pt) => Math.hypot(p[0] - q[0], p[1] - q[1])

/** The two ends of the picture's middle line, in cells: where u is 0 and where u is 1. */
export function pictureEnds(anim: SceneDoorAnim): [Pt, Pt] {
  const mx = anim.axisY[0] / 2
  const my = anim.axisY[1] / 2
  return [
    [anim.origin[0] + mx, anim.origin[1] + my],
    [anim.origin[0] + anim.axisX[0] + mx, anim.origin[1] + anim.axisX[1] + my],
  ]
}

/** The leaves of a door. A single door has one; a double door has two, hinged at opposite ends. */
export function doorLeaves(door: Pick<SceneWallDoor, 'a' | 'b'> & { anim: SceneDoorAnim }): DoorLeaf[] {
  const anim = door.anim
  const [p0, p1] = pictureEnds(anim)
  if (anim.double) {
    return [
      { clip: [0, 0.5], pivot: p0, sign: 1 },
      { clip: [0.5, 1], pivot: p1, sign: -1 },
    ]
  }
  const hinge = anim.hinge === 'b' ? door.b : door.a
  const pivot = dist(hinge, p0) <= dist(hinge, p1) ? p0 : p1
  return [{ clip: [0, 1], pivot, sign: 1 }]
}

/** How far a leaf has turned, in degrees, at `progress` (0 closed, 1 open). Positive is clockwise on screen. */
export function leafAngle(leaf: DoorLeaf, anim: SceneDoorAnim, progress: number): number {
  return leaf.sign * anim.dir * anim.swing * progress
}

/** SVG matrix that maps the picture's unit square onto the map, in pixels. */
export function pictureMatrix(anim: SceneDoorAnim, cellPx: number, offsetX: number, offsetY: number): [number, number, number, number, number, number] {
  return [
    anim.axisX[0] * cellPx, anim.axisX[1] * cellPx,
    anim.axisY[0] * cellPx, anim.axisY[1] * cellPx,
    offsetX + anim.origin[0] * cellPx, offsetY + anim.origin[1] * cellPx,
  ]
}

export const DEFAULT_SWING_MS = 750

/** Smooth start and stop. `t` runs 0 to 1. */
export function easeInOut(t: number): number {
  const x = Math.min(1, Math.max(0, t))
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2
}

/** One swing in progress: from one openness to another over `ms`, starting at `t0`. */
export interface Swing {
  from: number
  to: number
  t0: number
  ms: number
}

/** The openness (0 to 1) of a swing at time `now`, and whether it has finished. */
export function swingAt(s: Swing, now: number): { progress: number; done: boolean } {
  const t = s.ms <= 0 ? 1 : (now - s.t0) / s.ms
  if (t >= 1) return { progress: s.to, done: true }
  return { progress: s.from + (s.to - s.from) * easeInOut(t), done: false }
}
