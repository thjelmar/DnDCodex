import { useEffect, useRef } from 'react'
import type { SceneGrid } from '../db/types'
import type { LiveDoor } from '../lib/liveDoors'
import { DEFAULT_SWING_MS } from '../lib/doorArt'
import { DoorArtLayer, useDoorSwings } from './DoorArt'

// Door art on a player's board (T-253): the pictures, closed or open as the DM left them. When the
// DM opens or closes a door, it swings here too. Players can't click doors.

export function PlayerDoorArt({ grid, doors, sceneId }: { grid: SceneGrid; doors: LiveDoor[] | null; sceneId: string }) {
  const swings = useDoorSwings(!!grid.calm)
  const seen = useRef(new Map<string, boolean>())
  const seenScene = useRef(sceneId)
  useEffect(() => {
    // A different map has its own doors; ids repeat between maps, so start clean.
    if (seenScene.current !== sceneId) { seen.current = new Map(); seenScene.current = sceneId }
    const next = new Map<string, boolean>()
    for (const d of doors ?? []) {
      const was = seen.current.get(d.id)
      if (was !== undefined && was !== d.open) swings.start(d.id, was ? 1 : 0, d.open ? 1 : 0, d.anim.ms ?? DEFAULT_SWING_MS, () => {})
      next.set(d.id, d.open)
    }
    seen.current = next
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [doors, sceneId])
  if (!doors?.length) return null
  return <DoorArtLayer grid={grid} doors={doors} swings={swings} />
}
