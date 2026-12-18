import { useEffect, useId, useRef } from 'react'
import type { SceneGrid } from '../db/types'
import { FLICKER_FRAME_MS, flickerAt } from '../lib/flicker'
import { glowPolygon, type Glow } from '../lib/light'
import type { Bounds, Seg } from '../lib/sight'

// Flames over the lighting picture (T-250). Each flickering light gets a soft warm glow that
// breathes. The glow is cut to where walls let the light reach, and masked by the lighting
// picture's own "what this viewer sees lit" layer, so it never hints at an unseen light (T-258).

const WARM = '#ffb35c'

interface Props {
  grid: SceneGrid
  width: number
  height: number
  segments: Seg[]
  bounds: Bounds
  glows: Glow[]
  /** The lit-and-seen layer of the lighting picture. */
  mask: string
  /** The DM's view draws at half strength, like the rest of the lighting. */
  half: boolean
}

export function FlickerLayer({ grid, width, height, segments, bounds, glows, mask, half }: Props) {
  const id = useId()
  const flames = useRef<(SVGCircleElement | null)[]>([])
  const c = grid.cellPx
  const lights = glows.map((g) => ({
    color: g.color ?? WARM,
    x: grid.offsetX + g.col * c,
    y: grid.offsetY + g.row * c,
    r: (Math.max(g.brightFt, g.dimFt) / 5) * c,
    points: glowPolygon(g, segments, bounds).points.map(([x, y]) => `${grid.offsetX + x * c},${grid.offsetY + y * c}`).join(' '),
  }))
  const radii = useRef<number[]>([])
  radii.current = lights.map((l) => l.r)

  // One loop for all the flames; it exists only while this layer does.
  useEffect(() => {
    let raf = 0
    let last = 0
    const tick = (t: number) => {
      raf = requestAnimationFrame(tick)
      if (t - last < FLICKER_FRAME_MS) return
      last = t
      flames.current.forEach((el, i) => {
        if (!el) return
        const f = flickerAt(t, i)
        el.setAttribute('r', String((radii.current[i] ?? 0) * f.radius))
        el.setAttribute('opacity', f.strength.toFixed(3))
      })
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [])

  return (
    <g data-testid="flicker-layer" data-count={lights.length} pointerEvents="none" opacity={half ? 0.5 : 1}>
      <mask id={`${id}-seen`} maskUnits="userSpaceOnUse" x={0} y={0} width={width} height={height} style={{ maskType: 'alpha' }}>
        <image href={mask} x={0} y={0} width={width} height={height} preserveAspectRatio="none" />
      </mask>
      <g mask={`url(#${id}-seen)`}>
        {lights.map((l, i) => (
          <g key={i}>
            <radialGradient id={`${id}-g${i}`}>
              <stop offset="0" stopColor={l.color} stopOpacity={0.3} />
              <stop offset="0.5" stopColor={l.color} stopOpacity={0.18} />
              <stop offset="1" stopColor={l.color} stopOpacity={0} />
            </radialGradient>
            <clipPath id={`${id}-c${i}`}>
              <polygon points={l.points} />
            </clipPath>
            <circle
              ref={(el) => { flames.current[i] = el }}
              data-testid="flame"
              cx={l.x}
              cy={l.y}
              r={l.r}
              opacity={0.75}
              fill={`url(#${id}-g${i})`}
              clipPath={`url(#${id}-c${i})`}
            />
          </g>
        ))}
      </g>
    </g>
  )
}
