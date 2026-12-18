import { useEffect, useState } from 'react'
import { drawLighting, type LightingInput } from '../lib/lightCanvas'
import { lightCaps, useLightQuality } from '../lib/lightQuality'
import type { Pt } from '../lib/sight'

// Dynamic lighting over the map and under the tokens (T-249). Drawn on a canvas and laid into
// the board's SVG as a picture, so panning and zooming cost nothing.

/** The nearest lights to the viewers (or the map's middle) when there are more than the cap. */
function nearest(i: Omit<LightingInput, 'maxSide'>, max: number): LightingInput['glows'] {
  if (i.glows.length <= max) return i.glows
  const from: Pt[] = i.viewers?.length
    ? i.viewers.map((v) => v.center)
    : [[(i.bounds.minX + i.bounds.maxX) / 2, (i.bounds.minY + i.bounds.maxY) / 2]]
  const near = (g: LightingInput['glows'][number]) => Math.min(...from.map(([x, y]) => Math.hypot(g.col - x, g.row - y)))
  return [...i.glows].sort((a, b) => near(a) - near(b)).slice(0, max)
}

export function LightingLayer(props: Omit<LightingInput, 'maxSide'>) {
  const quality = useLightQuality()
  const [url, setUrl] = useState<string | null>(null)
  const key = JSON.stringify([props, quality])
  useEffect(() => {
    let dead = false
    const { maxSide, maxLights } = lightCaps(quality)
    drawLighting({ ...props, glows: nearest(props, maxLights), maxSide }).toBlob((blob) => {
      if (!dead && blob) setUrl(URL.createObjectURL(blob))
    })
    return () => {
      dead = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])
  // The old picture is let go once the new one is on screen.
  useEffect(() => () => void (url && URL.revokeObjectURL(url)), [url])
  if (!url) return null
  return (
    <image
      href={url}
      x={0}
      y={0}
      width={props.width}
      height={props.height}
      preserveAspectRatio="none"
      pointerEvents="none"
      data-testid="lighting-layer"
      data-view={props.viewers ? 'player' : 'dm'}
      data-lights={props.glows.length}
    />
  )
}
