import type { SceneGrid, TokenVision } from '../db/types'
import { darknessOf, DARK_FROM, glowPolygon, type Glow } from './light.ts'
import { visibilityPolygon, type Bounds, type Polygon, type Pt, type Seg } from './sight.ts'

// The lighting picture (T-249): darkness with the lights and senses cut out of it. It is drawn
// once per change in map space (not per pan or zoom) and laid over the map under the tokens.

export interface Viewer {
  center: Pt
  /** Half the token's size, so ranges count from its edge. */
  reach: number
  vision?: TokenVision | null
}

export interface LightingInput {
  width: number
  height: number
  grid: SceneGrid
  /** What stops sight, in cells. */
  segments: Seg[]
  bounds: Bounds
  glows: Glow[]
  /** Who is looking. Null = the DM's view: no line of sight, at half strength. */
  viewers: Viewer[] | null
  /** Fog is on, so what nobody sees now is a gray memory and not black. */
  fogOn: boolean
  maxSide: number
}

const SHADE = '14,16,24'
const MEMORY = 0.72

function path(ctx: CanvasRenderingContext2D, p: Polygon) {
  ctx.beginPath()
  p.points.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)))
  ctx.closePath()
}

function circle(ctx: CanvasRenderingContext2D, [x, y]: Pt, r: number) {
  ctx.beginPath()
  ctx.arc(x, y, r, 0, Math.PI * 2)
}

/** `onSeen` gets the layer of what is lit (and, for a viewer, seen): flames are masked by it. */
export function drawLighting(i: LightingInput, onSeen?: (lit: HTMLCanvasElement) => void): HTMLCanvasElement {
  const darkness = darknessOf(i.grid)
  const scale = Math.min(1, i.maxSide / Math.max(i.width, i.height))
  const layer = () => {
    const c = document.createElement('canvas')
    c.width = Math.max(1, Math.round(i.width * scale))
    c.height = Math.max(1, Math.round(i.height * scale))
    const ctx = c.getContext('2d')!
    const k = i.grid.cellPx * scale
    ctx.setTransform(k, 0, 0, k, i.grid.offsetX * scale, i.grid.offsetY * scale)
    return ctx
  }
  const { minX, minY, maxX, maxY } = i.bounds
  const whole = (ctx: CanvasRenderingContext2D) => ctx.fillRect(minX, minY, maxX - minX, maxY - minY)
  const paste = (to: CanvasRenderingContext2D, from: CanvasRenderingContext2D, op: GlobalCompositeOperation) => {
    to.save()
    to.setTransform(1, 0, 0, 1, 0, 0)
    to.globalCompositeOperation = op
    to.drawImage(from.canvas, 0, 0)
    to.restore()
  }

  // How dark a square is that no light and no sense reaches: for the DM half the darkness,
  // for a viewer the gray memory (with fog) or black. Black, because a see-through shade shows
  // what the map picture has painted on it, such as the glow in a closed room (T-262). Squares in
  // sight still get only the darkness (the room light below). Full daylight hides nothing.
  const outside = i.viewers ? (i.fogOn ? MEMORY : darkness > 0 ? 1 : 0) : darkness * 0.5
  // How much of that is taken away where something shows the square: 1 = fully clear.
  const clear = layer()
  const roomLight = darkness >= DARK_FROM ? 0 : i.viewers ? Math.max(0, 1 - darkness / Math.max(outside, 0.01)) : 0
  if (roomLight > 0) {
    clear.fillStyle = `rgba(255,255,255,${roomLight})`
    whole(clear)
  }
  const sightOf = i.viewers?.map((v) => ({ v, poly: visibilityPolygon(v.center, i.segments, i.bounds) })) ?? []
  const inMagic = i.glows.filter((g) => g.kind === 'darkness')
  const polys = new Map(i.glows.map((g) => [g, glowPolygon(g, i.segments, i.bounds)]))

  for (const g of i.glows) {
    if (g.kind === 'darkness') continue
    const dim = Math.max(g.dimFt, g.brightFt) / 5
    if (dim <= 0) continue
    clear.save()
    path(clear, polys.get(g)!)
    clear.clip()
    const at = Math.min(0.99, Math.max(0, g.brightFt / 5 / dim))
    const fade = clear.createRadialGradient(g.col, g.row, 0, g.col, g.row, dim)
    fade.addColorStop(0, 'rgba(255,255,255,1)')
    fade.addColorStop(at, 'rgba(255,255,255,0.95)')
    fade.addColorStop(Math.min(1, at + 0.12), 'rgba(255,255,255,0.6)')
    fade.addColorStop(0.95, 'rgba(255,255,255,0.45)')
    fade.addColorStop(1, 'rgba(255,255,255,0)')
    clear.fillStyle = fade
    circle(clear, [g.col, g.row], dim)
    clear.fill()
    clear.restore()
  }

  // A viewer with limited normal sight gets room light and lamps only that far.
  const limited = sightOf.filter((s) => s.v.vision?.sightFt !== undefined)
  if (i.viewers && limited.length === sightOf.length && sightOf.length) {
    const range = layer()
    range.fillStyle = '#fff'
    for (const { v } of limited) {
      circle(range, v.center, v.vision!.sightFt! / 5 + v.reach)
      range.fill()
    }
    paste(clear, range, 'destination-in')
  }

  // Magical darkness takes the light away again.
  clear.save()
  clear.globalCompositeOperation = 'destination-out'
  for (const g of inMagic) {
    clear.save()
    path(clear, polys.get(g)!)
    clear.clip()
    circle(clear, [g.col, g.row], g.dimFt / 5)
    clear.fill()
    clear.restore()
  }
  clear.restore()

  // The black of magical darkness, kept apart so truesight and devil's sight can cut into it.
  const magic = layer()
  for (const g of inMagic) {
    magic.save()
    path(magic, polys.get(g)!)
    magic.clip()
    magic.fillStyle = `rgba(0,0,0,${i.viewers ? 0.96 : 0.45})`
    circle(magic, [g.col, g.row], g.dimFt / 5)
    magic.fill()
    magic.restore()
  }

  for (const { v, poly } of sightOf) {
    const s = v.vision ?? {}
    const pierce = Math.max(s.blindsightFt ?? 0, s.truesightFt ?? 0, s.devilsSightFt ?? 0)
    for (const [ft, alpha, cuts] of [[s.darkvisionFt ?? 0, 0.6, false], [pierce, 0.75, true]] as const) {
      if (!ft) continue
      for (const ctx of cuts ? [clear, magic] : [clear]) {
        ctx.save()
        path(ctx, poly)
        ctx.clip()
        if (ctx === magic) ctx.globalCompositeOperation = 'destination-out'
        ctx.fillStyle = `rgba(255,255,255,${ctx === magic ? 1 : alpha})`
        circle(ctx, v.center, ft / 5 + v.reach)
        ctx.fill()
        ctx.restore()
      }
    }
  }

  // Only what is in someone's line of sight can be clear.
  if (i.viewers) {
    const los = layer()
    los.fillStyle = '#fff'
    for (const { poly } of sightOf) {
      path(los, poly)
      los.fill()
    }
    paste(clear, los, 'destination-in')
    paste(magic, los, 'destination-in')
  }

  const out = layer()
  out.fillStyle = `rgba(${SHADE},${outside})`
  whole(out)
  paste(out, clear, 'destination-out')
  // A faint color where each light falls. A viewer gets it only where their tokens reveal
  // something: painted anywhere else it would give away a light nobody can see (T-258).
  const tint = layer()
  tint.globalAlpha = 0.25
  for (const g of i.glows) {
    if (g.kind === 'darkness' || !g.color || darkness === 0) continue
    tint.save()
    path(tint, polys.get(g)!)
    tint.clip()
    tint.fillStyle = g.color
    circle(tint, [g.col, g.row], g.brightFt / 5)
    tint.fill()
    tint.restore()
  }
  if (i.viewers) paste(tint, clear, 'destination-in')
  paste(out, tint, 'source-atop')
  paste(out, magic, 'source-over')
  onSeen?.(clear.canvas)
  return out.canvas
}
