import type { SceneGrid, SceneLightSource, SceneWall, SceneWallDoor } from '../db/types'
import { DoorArtLayer, type DoorSwings } from './DoorArt'
import { WallsOverlay } from './WallsOverlay'

// The DM's door layers on the board (T-253). Door pictures are map art: they are drawn whenever the
// scene has them, and a click swings the door even with the markers off. The markers (wall lines,
// door outlines, light rings) are drawn only when `showMarkers` is on.

interface Props {
  grid: SceneGrid
  walls: SceneWall[]
  wallDoors: SceneWallDoor[]
  lights: SceneLightSource[]
  showMarkers: boolean
  onToggleDoor?: (id: string) => void
  /** Lock or unlock a door: hold it, right-click it, Shift-click it, or press L (T-256). */
  onLockDoor?: (id: string) => void
  /** Select a light. With the markers off, the lights' own dots still show (T-260). */
  onPickLight?: (id: string) => void
  /** The swings in progress. The page owns them so the wall editor can swing a door too (T-254). */
  swings: DoorSwings
}

export function DmBoardDoors({ grid, walls, wallDoors, lights, showMarkers, onToggleDoor, onLockDoor, onPickLight, swings }: Props) {
  return (
    <>
      <DoorArtLayer grid={grid} doors={wallDoors} swings={swings} onToggleDoor={showMarkers ? undefined : onToggleDoor} onLockDoor={showMarkers ? undefined : onLockDoor} />
      {(showMarkers || onPickLight) && (
        <WallsOverlay grid={grid} walls={walls} wallDoors={wallDoors} lights={lights} lightsOnly={!showMarkers}
          onToggleDoor={onToggleDoor} onLockDoor={onLockDoor} onPickLight={onPickLight} swings={swings} />
      )}
    </>
  )
}
