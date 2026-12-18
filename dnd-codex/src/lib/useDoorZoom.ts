import { useEffect, useRef, useState, type RefObject } from 'react'
import { flushSync } from 'react-dom'
import { play, reducedMotion } from '../components/WorldMapStage'
import { START_TRACK, clipBoard, doorBoard, newMapReady, planZoom, zoomOrigin, type ZoomTrack } from './doorZoom'
import type { LiveTransition } from './liveDoor'
import type { useLiveScene } from '../auth/liveScene'

type Live = ReturnType<typeof useLiveScene>
type Held = { scene: NonNullable<Live['scene']>; tokens: Live['tokens']; mapUrl: Live['mapUrl']; transition: LiveTransition }

/**
 * The player's side of a door move (T-220). Returns the live scene to draw. When the DM
 * opens or leaves a door's map, it keeps drawing the old map and its tokens, zooms the
 * board, then swaps to the new map once its picture and tokens have arrived, so the old
 * tokens never show on the new map. Reduced motion, a late join and a timestamp the
 * player has already seen swap straight away.
 */
export function useDoorZoom(live: Live, boxRef: RefObject<HTMLElement | null>): Live {
  const [track, setTrack] = useState<ZoomTrack>(START_TRACK)
  const [held, setHeld] = useState<Held | null>(null)
  // The last view drawn, so the old map can be held on the render the new one arrives.
  const last = useRef<Held | null>(null)
  const liveRef = useRef(live)
  liveRef.current = live

  // Derived during render, so the first frame with the new map never reaches the screen.
  if (!held && !live.loading) {
    const scene = live.scene
    const plan = planZoom(track, scene, { reducedMotion: reducedMotion() || !!scene?.grid.calm })
    if (plan.track.sceneId !== track.sceneId || plan.track.seenAt !== track.seenAt) {
      setTrack(plan.track)
      if (plan.play && last.current) setHeld({ ...last.current, transition: plan.play })
    }
  }
  if (!held && live.scene) last.current = { scene: live.scene, tokens: live.tokens, mapUrl: live.mapUrl, transition: live.scene.transition as LiveTransition }

  const heldAt = held?.transition.at
  useEffect(() => {
    if (!held) return
    let cancelled = false
    const t = held.transition
    void (async () => {
      // Only the map board zooms (T-225); the page around it stays still.
      const box = doorBoard(boxRef.current)
      // Release to whatever the live row says now, and mark it as handled, so a second quick
      // move (or the DM stopping the live map) lands on the newest map with no replay.
      const release = () => {
        if (cancelled) return
        flushSync(() => {
          const s = liveRef.current.scene
          setTrack((tr) => ({ sceneId: s?.sceneId ?? null, seenAt: s?.transition?.at || tr.seenAt }))
          setHeld(null)
        })
      }
      if (!box) { release(); return }
      const started = Date.now()
      let unclip = clipBoard(box)
      const r = box.getBoundingClientRect()
      const at = (scene: Held['scene']) => zoomOrigin({ width: r.width, height: r.height }, scene, t)
      const enter = t.kind === 'enter'
      // Enter: the old map zooms toward the door. Leave: the old map shrinks away.
      if (enter) await play('open', box, undefined, at(held.scene))
      else await play('close', undefined, box, { x: r.width / 2, y: r.height / 2 }, true)
      while (!cancelled && !newMapReady(held, liveRef.current, Date.now() - started)) await new Promise((res) => setTimeout(res, 50))
      if (cancelled) { unclip(); return }
      const next = liveRef.current.scene
      const origin = next ? at(next) : { x: r.width / 2, y: r.height / 2 }
      const old = box.getAnimations()
      release()
      // A new map may mount its own board; zoom whichever board is on screen now.
      const nextBoard = doorBoard(boxRef.current) ?? box
      unclip(); unclip = clipBoard(nextBoard)
      if (enter) await play('open', undefined, nextBoard, origin)
      else await play('close', nextBoard, undefined, origin)
      unclip()
      for (const a of old) { try { a.cancel() } catch { /* already gone */ } }
    })()
    return () => { cancelled = true }
    // heldAt: one run per move.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [heldAt])

  return held ? { ...live, scene: held.scene, tokens: held.tokens, mapUrl: held.mapUrl } : live
}
