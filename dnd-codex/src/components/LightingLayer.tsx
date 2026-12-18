import { useEffect, useRef, useState } from 'react'
import { drawLighting, type LightingInput } from '../lib/lightCanvas'
import { lightCaps, useLightQuality } from '../lib/lightQuality'
import { FADE_MS, useStill } from '../lib/motion'
import type { Pt } from '../lib/sight'
import { FlickerLayer } from './FlickerLayer'

// Dynamic lighting over the map and under the tokens (T-249). Drawn on a canvas and laid into
// the board's SVG as a picture, so panning and zooming cost nothing. A changed picture fades
// over the old one, and flames flicker on top (T-250).

/** The nearest lights to the viewers (or the map's middle) when there are more than the cap. */
function nearest(i: Omit<LightingInput, 'maxSide'>, max: number): LightingInput['glows'] {
  if (i.glows.length <= max) return i.glows
  const from: Pt[] = i.viewers?.length
    ? i.viewers.map((v) => v.center)
    : [[(i.bounds.minX + i.bounds.maxX) / 2, (i.bounds.minY + i.bounds.maxY) / 2]]
  const near = (g: LightingInput['glows'][number]) => Math.min(...from.map(([x, y]) => Math.hypot(g.col - x, g.row - y)))
  return [...i.glows].sort((a, b) => near(a) - near(b)).slice(0, max)
}

type Props = Omit<LightingInput, 'maxSide'> & {
  /** The DM's "Reduce effects for everyone". */
  calm?: boolean
  /** Swap at once, without the fade (a token is being dragged). */
  instant?: boolean
}

interface Picture {
  url: string
  /** The lit-and-seen layer flames are masked by, when a light flickers. */
  mask: string | null
  /** The picture this one is fading over. */
  from: string | null
  flames: LightingInput['glows']
}

const toBlob = (c: HTMLCanvasElement) => new Promise<Blob | null>((done) => c.toBlob(done))

export function LightingLayer({ calm, instant, ...props }: Props) {
  const quality = useLightQuality()
  const still = useStill(calm)
  const [pic, setPic] = useState<Picture | null>(null)
  const shown = useRef<Picture | null>(null)
  const flickers = !still && quality !== 'low'
  const fades = !still && !instant
  const key = JSON.stringify([props, quality, flickers])
  useEffect(() => {
    let dead = false
    const { maxSide, maxLights } = lightCaps(quality)
    const glows = nearest(props, maxLights)
    const flames = flickers && (props.grid.darkness !== 0) ? glows.filter((g) => g.flicker && g.kind !== 'darkness') : []
    let seen: HTMLCanvasElement | null = null
    const picture = drawLighting({ ...props, glows, maxSide }, flames.length ? (c) => { seen = c } : undefined)
    void (async () => {
      const [blob, maskBlob] = await Promise.all([toBlob(picture), seen ? toBlob(seen) : null])
      if (dead || !blob) return
      const url = URL.createObjectURL(blob)
      const mask = maskBlob ? URL.createObjectURL(maskBlob) : null
      // Ready to paint before it shows, so a fade never starts over an empty picture.
      const img = new Image()
      img.src = url
      await img.decode().catch(() => {})
      if (dead) {
        URL.revokeObjectURL(url)
        if (mask) URL.revokeObjectURL(mask)
        return
      }
      const next = { url, mask, flames, from: fades ? shown.current?.url ?? null : null }
      shown.current = next
      setPic(next)
    })()
    return () => {
      dead = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])
  // The fade is over: drop the old picture.
  useEffect(() => {
    if (!pic?.from) return
    const t = window.setTimeout(() => setPic((p) => (p === pic ? (shown.current = { ...pic, from: null }) : p)), FADE_MS)
    return () => window.clearTimeout(t)
  }, [pic])
  // Pictures are let go once nothing on screen uses them.
  const held = useRef(new Set<string>())
  useEffect(() => {
    const used = new Set([pic?.url, pic?.from, pic?.mask].filter((u): u is string => !!u))
    for (const u of held.current) if (!used.has(u)) URL.revokeObjectURL(u)
    held.current = used
  }, [pic])
  useEffect(() => () => held.current.forEach((u) => URL.revokeObjectURL(u)), [])
  if (!pic) return null
  const size = { x: 0, y: 0, width: props.width, height: props.height, preserveAspectRatio: 'none', pointerEvents: 'none' }
  return (
    <>
      {/* plus-lighter inside its own group mixes the two exactly: the map never shows through
          darker-to-darker changes the way two stacked see-through pictures would let it. */}
      <g style={{ isolation: 'isolate' }}>
        {pic.from && !still && <image key={pic.from} href={pic.from} {...size} className="bm-light-out" data-testid="lighting-fading" />}
        <image
          key={pic.url}
          href={pic.url}
          {...size}
          className={pic.from && !still ? 'bm-light-in' : undefined}
          data-testid="lighting-layer"
          data-view={props.viewers ? 'player' : 'dm'}
          data-lights={props.glows.length}
        />
      </g>
      {pic.mask && flickers && pic.flames.length > 0 && (
        <FlickerLayer
          grid={props.grid}
          width={props.width}
          height={props.height}
          segments={props.segments}
          bounds={props.bounds}
          glows={pic.flames}
          mask={pic.mask}
          half={!props.viewers}
        />
      )}
    </>
  )
}
