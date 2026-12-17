import type { SceneGrid, SceneLightSource, SceneWall, SceneWallDoor } from '../db/types'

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

/** A 44px-wide screen target around a door, whatever the zoom. */
const HIT_PX = 44

export function WallsOverlay({ grid, walls, wallDoors, lights, onToggleDoor }: Props) {
  const c = grid.cellPx
  const px = (p: [number, number]) => ({ x: grid.offsetX + p[0] * c, y: grid.offsetY + p[1] * c })
  return (
    <g className="walls-overlay" data-testid="walls-overlay">
      {walls.map((w) => {
        const a = px(w.a)
        const b = px(w.b)
        return (
          <line key={w.id} x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke={WALL} strokeWidth={2.5} strokeLinecap="round"
            vectorEffect="non-scaling-stroke" pointerEvents="none" data-testid="overlay-wall" />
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
        const color = d.open ? DOOR_OPEN : DOOR_CLOSED
        const state = d.open ? 'open' : 'closed'
        const toggle = () => { if (!d.locked) onToggleDoor?.(d.id) }
        return (
          <g
            key={d.id}
            data-testid="overlay-door"
            data-open={d.open ? 'true' : 'false'}
            role={onToggleDoor ? 'button' : undefined}
            tabIndex={onToggleDoor ? 0 : undefined}
            aria-label={`Door, ${state}${d.locked ? ', locked' : onToggleDoor ? `. Press to ${d.open ? 'close' : 'open'}` : ''}`}
            style={onToggleDoor ? { cursor: 'pointer' } : undefined}
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => { e.stopPropagation(); toggle() }}
            onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggle() } }}
          >
            {/* Closed: a solid bar. Open: a dashed outline, so the gap reads as open. */}
            <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke={color} strokeWidth={d.open ? 2.5 : 6} strokeLinecap="butt"
              strokeDasharray={d.open ? '5 5' : undefined} vectorEffect="non-scaling-stroke" />
            <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke="transparent" strokeWidth={HIT_PX} strokeLinecap="round"
              vectorEffect="non-scaling-stroke" pointerEvents={onToggleDoor ? 'stroke' : 'none'} />
          </g>
        )
      })}
    </g>
  )
}
