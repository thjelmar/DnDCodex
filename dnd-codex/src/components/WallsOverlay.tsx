import { useCallback, useEffect, useRef, useState } from 'react'
import type { SceneGrid, SceneLightSource, SceneWall, SceneWallDoor } from '../db/types'
import { DEFAULT_SWING_MS, doorLeaves, leafAngle, pictureMatrix, swingAt, type Swing } from '../lib/doorArt'

// The DM's view of a map's walls, doors and lights (T-246). Drawn inside the board's SVG.
// Players never get this layer: it is not part of the live scene payload.

interface Props {
  grid: SceneGrid
  walls: SceneWall[]
  wallDoors: SceneWallDoor[]
  lights: SceneLightSource[]
  /** Click a door to open or close it. Omit to draw doors without a click. */
  onToggleDoor?: (id: string) => void
}

const WALL = '#ff4d6d'
const DOOR_CLOSED = '#ffb020'
const DOOR_OPEN = '#4ade80'
const LIGHT = '#ffd84a'
const WINDOW = '#7dd3fc'
const SECRET = '#c084fc'

/** A 44px-wide screen target around a door, whatever the zoom. */
const HIT_PX = 44

type Running = Swing & { done: () => void }

/**
 * Door swings in progress (T-251). `start` runs one and calls `done` when it ends; the caller saves
 * the new state then. A door already swinging ignores a second start, so a quick double click can't
 * leave the door half way. With reduced motion the swing is skipped and `done` runs at once.
 */
function useDoorSwings() {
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
  const progressOf = (d: SceneWallDoor) => {
    const s = swings[d.id]
    return s ? swingAt(s, now).progress : d.open ? 1 : 0
  }
  return { start, progressOf, swinging: (id: string) => !!swings[id] }
}

/** The picture of an animated door at `progress` (0 closed, 1 open): each leaf turns about its hinge. */
function DoorPicture({ door, grid, progress }: { door: SceneWallDoor & { anim: NonNullable<SceneWallDoor['anim']> }; grid: SceneGrid; progress: number }) {
  const anim = door.anim
  const m = pictureMatrix(anim, grid.cellPx, grid.offsetX, grid.offsetY)
  return (
    <g pointerEvents="none" data-testid="door-picture" data-progress={progress.toFixed(2)}>
      {doorLeaves({ a: door.a, b: door.b, anim }).map((leaf, i) => {
        const pivot = { x: grid.offsetX + leaf.pivot[0] * grid.cellPx, y: grid.offsetY + leaf.pivot[1] * grid.cellPx }
        const clipId = `doorclip-${door.id}-${i}`
        const whole = leaf.clip[0] === 0 && leaf.clip[1] === 1
        return (
          <g key={i} transform={`rotate(${leafAngle(leaf, anim, progress)} ${pivot.x} ${pivot.y})`}>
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

export function WallsOverlay({ grid, walls, wallDoors, lights, onToggleDoor }: Props) {
  const c = grid.cellPx
  const px = (p: [number, number]) => ({ x: grid.offsetX + p[0] * c, y: grid.offsetY + p[1] * c })
  const swings = useDoorSwings()
  return (
    <g className="walls-overlay" data-testid="walls-overlay">
      {walls.map((w) => {
        const a = px(w.a)
        const b = px(w.b)
        if (w.kind === 'window') {
          // A window: a pale band with a dark line down the middle.
          return (
            <g key={w.id} pointerEvents="none" data-testid="overlay-wall" data-type="window">
              <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke={WINDOW} strokeWidth={6} strokeLinecap="butt" vectorEffect="non-scaling-stroke" />
              <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke="#0b1220" strokeWidth={1.5} strokeLinecap="butt" vectorEffect="non-scaling-stroke" />
            </g>
          )
        }
        return (
          <line key={w.id} x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke={WALL} strokeWidth={2.5} strokeLinecap="round"
            vectorEffect="non-scaling-stroke" pointerEvents="none" data-testid="overlay-wall" data-type="wall" />
        )
      })}
      {lights.map((l) => {
        const x = grid.offsetX + l.col * c
        const y = grid.offsetY + l.row * c
        const dim = (l.dimFt / 5) * c
        const bright = (l.brightFt / 5) * c
        const color = l.color ?? LIGHT
        const on = l.on === true
        return (
          <g key={l.id} pointerEvents="none" data-testid="overlay-light" data-on={on ? 'true' : 'false'}>
            <circle cx={x} cy={y} r={dim} fill={on ? color : 'none'} fillOpacity={0.12} stroke={color} strokeOpacity={on ? 0.8 : 0.55}
              strokeWidth={1.5} strokeDasharray="6 5" vectorEffect="non-scaling-stroke" />
            <circle cx={x} cy={y} r={bright} fill="none" stroke={color} strokeOpacity={on ? 0.8 : 0.4} strokeWidth={1}
              strokeDasharray="2 4" vectorEffect="non-scaling-stroke" />
            <circle cx={x} cy={y} r={Math.max(4, c * 0.14)} fill={on ? color : '#000'} fillOpacity={on ? 1 : 0.55} stroke={color} strokeWidth={2}
              vectorEffect="non-scaling-stroke" />
          </g>
        )
      })}
      {wallDoors.map((d) => {
        const a = px(d.a)
        const b = px(d.b)
        const color = d.secret ? SECRET : d.open ? DOOR_OPEN : DOOR_CLOSED
        const state = d.open ? 'open' : 'closed'
        const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }
        const mark = Math.max(8, c * 0.3)
        const anim = d.anim
        const progress = swings.progressOf(d)
        const toggle = () => {
          if (d.locked || !onToggleDoor) return
          if (!anim) { onToggleDoor(d.id); return }
          swings.start(d.id, d.open ? 1 : 0, d.open ? 0 : 1, anim.ms ?? DEFAULT_SWING_MS, () => onToggleDoor(d.id))
        }
        return (
          <g
            key={d.id}
            data-testid="overlay-door"
            data-open={d.open ? 'true' : 'false'}
            data-type={d.secret ? 'secret' : 'door'}
            data-locked={d.locked ? 'true' : 'false'}
            data-animated={anim ? 'true' : 'false'}
            data-swinging={swings.swinging(d.id) ? 'true' : 'false'}
            role={onToggleDoor ? 'button' : undefined}
            tabIndex={onToggleDoor ? 0 : undefined}
            aria-label={`${d.secret ? 'Secret door' : 'Door'}, ${state}${d.locked ? ', locked' : onToggleDoor ? `. Press to ${d.open ? 'close' : 'open'}` : ''}`}
            style={onToggleDoor ? { cursor: 'pointer' } : undefined}
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => { e.stopPropagation(); toggle() }}
            onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggle() } }}
          >
            {anim && <DoorPicture door={{ ...d, anim }} grid={grid} progress={progress} />}
            {/* Closed: a solid bar. Open: a dashed outline, so the gap reads as open. */}
            <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke={color} strokeWidth={d.open ? 2.5 : anim ? 3 : 6} strokeLinecap="butt" strokeOpacity={anim ? 0.9 : 1}
              strokeDasharray={d.open ? '5 5' : d.secret ? '2 4' : undefined} vectorEffect="non-scaling-stroke" />
            {d.secret && (
              <text x={mid.x} y={mid.y - mark * 0.6} fontSize={mark} textAnchor="middle" fill={SECRET} stroke="#0b1220" strokeWidth={mark * 0.12}
                paintOrder="stroke" pointerEvents="none" data-testid="door-secret-mark">S</text>
            )}
            {d.locked && (
              <text x={mid.x} y={mid.y + mark * 1.4} fontSize={mark} textAnchor="middle" pointerEvents="none" data-testid="door-lock-mark">🔒</text>
            )}
            <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke="transparent" strokeWidth={HIT_PX} strokeLinecap="round"
              vectorEffect="non-scaling-stroke" pointerEvents={onToggleDoor ? 'stroke' : 'none'} />
          </g>
        )
      })}
    </g>
  )
}
