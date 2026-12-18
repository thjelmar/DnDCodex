import { useCallback, useEffect, useRef, useState } from 'react'
import type { SceneGrid, SceneWallDoor } from '../db/types'
import { DEFAULT_SWING_MS, doorLeaves, leafAngle, pictureEnds, pictureMatrix, swingAt, type Swing } from '../lib/doorArt'

// Door art is map art (T-253). The picture of an animated door is drawn whenever the scene has it,
// for the DM and for players, whether or not the wall markers are shown. This file holds the picture,
// the swing, and a layer that draws every animated door on a board.

/** A 44px-wide screen target around a door, whatever the zoom. */
export const HIT_PX = 44

type Running = Swing & { done: () => void }

export type DoorSwings = ReturnType<typeof useDoorSwings>

/**
 * Door swings in progress (T-251). `start` runs one and calls `done` when it ends; the caller saves
 * the new state then. A door already swinging ignores a second start, so a quick double click can't
 * leave the door half way. With reduced motion the swing is skipped and `done` runs at once.
 */
export function useDoorSwings() {
  const [swings, setSwings] = useState<Record<string, Running>>({})
  const [now, setNow] = useState(0)
  const live = useRef(swings)
  live.current = swings
  const active = Object.keys(swings).length > 0

  useEffect(() => {
    if (!active) return
    let raf = 0
    const tick = () => {
      const t = performance.now()
      setNow(t)
      const ended = Object.entries(live.current).filter(([, s]) => swingAt(s, t).done)
      if (ended.length) {
        const rest = { ...live.current }
        for (const [id] of ended) delete rest[id]
        live.current = rest
        setSwings(rest)
        for (const [, s] of ended) s.done()
      }
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [active])

  const start = useCallback((id: string, from: number, to: number, ms: number, done: () => void) => {
    if (live.current[id]) return
    const reduce = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    if (reduce || ms <= 0) {
      done()
      return
    }
    const t0 = performance.now()
    const next = { ...live.current, [id]: { from, to, t0, ms, done } }
    live.current = next
    setNow(t0)
    setSwings(next)
  }, [])

  /** How open a door is right now, 0 to 1. */
  const progressOf = (d: Pick<SceneWallDoor, 'id' | 'open'>) => {
    const s = swings[d.id]
    return s ? swingAt(s, now).progress : d.open ? 1 : 0
  }
  return { start, progressOf, swinging: (id: string) => !!swings[id] }
}

/** Click on a door: swing it (if it has art), then flip its state. */
export function toggleWithSwing(d: Pick<SceneWallDoor, 'id' | 'open' | 'locked' | 'anim'>, swings: DoorSwings, onToggle?: (id: string) => void) {
  if (d.locked || !onToggle) return
  if (!d.anim) { onToggle(d.id); return }
  swings.start(d.id, d.open ? 1 : 0, d.open ? 0 : 1, d.anim.ms ?? DEFAULT_SWING_MS, () => onToggle(d.id))
}

type AnimDoor = Pick<SceneWallDoor, 'id' | 'a' | 'b' | 'open'> & { anim: NonNullable<SceneWallDoor['anim']> }

/** The picture of an animated door at `progress` (0 closed, 1 open): each leaf turns about its hinge. */
export function DoorPicture({ door, grid, progress }: { door: AnimDoor; grid: SceneGrid; progress: number }) {
  const anim = door.anim
  const m = pictureMatrix(anim, grid.cellPx, grid.offsetX, grid.offsetY)
  const leaves = doorLeaves({ a: door.a, b: door.b, anim })
  const [e0, e1] = pictureEnds(anim)
  const mid: [number, number] = [(e0[0] + e1[0]) / 2, (e0[1] + e1[1]) / 2]
  const lit = progress > 0.02
  return (
    <g pointerEvents="none" data-testid="door-picture" data-progress={progress.toFixed(2)}>
      {lit && leaves.map((leaf, i) => {
        // T-255: an open door shows where it swung. A dashed arc runs from the closed tip to the open tip.
        const tipCells: [number, number] = anim.double ? mid : (Math.hypot(leaf.pivot[0] - e0[0], leaf.pivot[1] - e0[1]) < 1e-6 ? e1 : e0)
        const px = grid.offsetX + leaf.pivot[0] * grid.cellPx
        const py = grid.offsetY + leaf.pivot[1] * grid.cellPx
        const tx = grid.offsetX + tipCells[0] * grid.cellPx
        const ty = grid.offsetY + tipCells[1] * grid.cellPx
        const r = Math.hypot(tx - px, ty - py)
        const ang = (leafAngle(leaf, anim, progress) * Math.PI) / 180
        const ox = px + (tx - px) * Math.cos(ang) - (ty - py) * Math.sin(ang)
        const oy = py + (tx - px) * Math.sin(ang) + (ty - py) * Math.cos(ang)
        return (
          <path key={'arc' + i} data-testid="door-swing-arc" d={`M ${tx} ${ty} A ${r} ${r} 0 0 ${ang >= 0 ? 1 : 0} ${ox} ${oy}`}
            fill="none" stroke="#ffd166" strokeWidth={2.5} strokeDasharray="6 5" strokeLinecap="round" vectorEffect="non-scaling-stroke" opacity={0.95} />
        )
      })}
      {leaves.map((leaf, i) => {
        const pivot = { x: grid.offsetX + leaf.pivot[0] * grid.cellPx, y: grid.offsetY + leaf.pivot[1] * grid.cellPx }
        const clipId = `doorclip-${door.id}-${i}`
        const whole = leaf.clip[0] === 0 && leaf.clip[1] === 1
        return (
          <g key={i} transform={`rotate(${leafAngle(leaf, anim, progress)} ${pivot.x} ${pivot.y})`} style={lit ? { filter: 'drop-shadow(0 0 3px #ffd166) drop-shadow(0 0 1px #000)' } : undefined}>
            {!whole && (
              <clipPath id={clipId}>
                <rect x={leaf.clip[0]} y={0} width={leaf.clip[1] - leaf.clip[0]} height={1} />
              </clipPath>
            )}
            <g transform={`matrix(${m.join(' ')})`} clipPath={whole ? undefined : `url(#${clipId})`}>
              <image href={anim.img} x={0} y={0} width={1} height={1} preserveAspectRatio="none" />
            </g>
          </g>
        )
      })}
    </g>
  )
}

interface LayerProps {
  grid: SceneGrid
  doors: Pick<SceneWallDoor, 'id' | 'a' | 'b' | 'open' | 'locked' | 'anim'>[]
  swings: DoorSwings
  /** Click a door to open or close it (DM). Omit for a picture only (players). */
  onToggleDoor?: (id: string) => void
}

/** Every animated door of a board, drawn as map art. With `onToggleDoor` each door also has a 44px click target. */
export function DoorArtLayer({ grid, doors, swings, onToggleDoor }: LayerProps) {
  const c = grid.cellPx
  return (
    <g className="door-art-layer" data-testid="door-art-layer" pointerEvents="none">
      {doors.map((d) => {
        if (!d.anim) return null
        const a = { x: grid.offsetX + d.a[0] * c, y: grid.offsetY + d.a[1] * c }
        const b = { x: grid.offsetX + d.b[0] * c, y: grid.offsetY + d.b[1] * c }
        const toggle = () => toggleWithSwing(d, swings, onToggleDoor)
        const click = !!onToggleDoor
        return (
          <g
            key={d.id}
            data-testid="door-art"
            data-open={d.open ? 'true' : 'false'}
            data-swinging={swings.swinging(d.id) ? 'true' : 'false'}
            role={click ? 'button' : undefined}
            tabIndex={click ? 0 : undefined}
            aria-label={click ? `Door, ${d.open ? 'open' : 'closed'}${d.locked ? ', locked' : `. Press to ${d.open ? 'close' : 'open'}`}` : undefined}
            style={click ? { cursor: 'pointer' } : undefined}
            onPointerDown={click ? (e) => e.stopPropagation() : undefined}
            onClick={click ? (e) => { e.stopPropagation(); toggle() } : undefined}
            onKeyDown={click ? (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggle() } } : undefined}
          >
            <DoorPicture door={{ ...d, anim: d.anim }} grid={grid} progress={swings.progressOf(d)} />
            {click && (
              <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke="transparent" strokeWidth={HIT_PX} strokeLinecap="round"
                vectorEffect="non-scaling-stroke" pointerEvents="stroke" />
            )}
          </g>
        )
      })}
    </g>
  )
}
