import type { SceneGrid, SceneLightSource, SceneWall, SceneWallDoor } from '../db/types'
import { HIT_PX, doorGestureProps, type DoorSwings } from './DoorArt'

// The DM's view of a map's walls, doors and lights (T-246). Drawn inside the board's SVG.
// Players never get this layer: it is not part of the live scene payload. The door pictures are not
// here: they are map art and live in DoorArt.tsx (T-253).

interface Props {
  grid: SceneGrid
  walls: SceneWall[]
  wallDoors: SceneWallDoor[]
  lights: SceneLightSource[]
  /** Click a door to open or close it. Omit to draw doors without a click. */
  onToggleDoor?: (id: string) => void
  /** Lock or unlock a door (T-256). */
  onLockDoor?: (id: string) => void
  /** A click on or near a light's marker selects it (T-260). */
  onPickLight?: (id: string) => void
  /** Draw the light markers alone, without walls, doors or reach rings. */
  lightsOnly?: boolean
  /** Swing state shared with the door art layer. */
  swings: DoorSwings
}

const WALL = '#ff4d6d'
const DOOR_CLOSED = '#ffb020'
const DOOR_OPEN = '#4ade80'
const LIGHT = '#ffd84a'
const WINDOW = '#7dd3fc'
const SECRET = '#c084fc'

export function WallsOverlay({ grid, walls, wallDoors, lights, onToggleDoor, onLockDoor, onPickLight, lightsOnly, swings }: Props) {
  const c = grid.cellPx
  const px = (p: [number, number]) => ({ x: grid.offsetX + p[0] * c, y: grid.offsetY + p[1] * c })
  return (
    <g className="walls-overlay" data-testid={lightsOnly ? 'light-markers' : 'walls-overlay'}>
      {!lightsOnly && walls.map((w) => {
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
        const color = l.kind === 'darkness' ? SECRET : l.color ?? LIGHT
        const on = l.on === true
        return (
          <g key={l.id} pointerEvents="none" data-testid="overlay-light" data-on={on ? 'true' : 'false'}>
            {!lightsOnly && <>
            <circle cx={x} cy={y} r={dim} fill={on ? color : 'none'} fillOpacity={0.12} stroke={color} strokeOpacity={on ? 0.8 : 0.55}
              strokeWidth={1.5} strokeDasharray="6 5" vectorEffect="non-scaling-stroke" />
            <circle cx={x} cy={y} r={bright} fill="none" stroke={color} strokeOpacity={on ? 0.8 : 0.4} strokeWidth={1}
              strokeDasharray="2 4" vectorEffect="non-scaling-stroke" />
            </>}
            {/* A dark rim, so the dot stands out on lamp art. */}
            <circle cx={x} cy={y} r={Math.max(4, c * 0.14)} fill="none" stroke="#0b1220" strokeWidth={5} vectorEffect="non-scaling-stroke" />
            <circle cx={x} cy={y} r={Math.max(4, c * 0.14)} fill={on ? color : '#000'} fillOpacity={on ? 1 : 0.55} stroke={color} strokeWidth={2}
              vectorEffect="non-scaling-stroke" />
            {onPickLight && (
              // A dot-length line: its wide unscaled stroke stays finger-sized at any zoom.
              <line x1={x} y1={y} x2={x} y2={y} stroke="transparent" strokeWidth={HIT_PX} strokeLinecap="round"
                vectorEffect="non-scaling-stroke" pointerEvents="stroke" style={{ cursor: 'pointer' }} data-testid="light-hit"
                onPointerDown={(e) => e.stopPropagation()} onClick={() => onPickLight(l.id)} />
            )}
          </g>
        )
      })}
      {!lightsOnly && wallDoors.map((d) => {
        const a = px(d.a)
        const b = px(d.b)
        const color = d.secret ? SECRET : d.open ? DOOR_OPEN : DOOR_CLOSED
        const state = d.open ? 'open' : 'closed'
        const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }
        const mark = Math.max(8, c * 0.3)
        const anim = d.anim
        const g = onToggleDoor ? doorGestureProps(d, swings, onToggleDoor, onLockDoor) : undefined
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
            {...g}
          >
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
