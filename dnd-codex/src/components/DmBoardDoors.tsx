import type { SceneGrid, SceneLightSource, SceneWall, SceneWallDoor } from '../db/types'
import { DoorArtLayer, useDoorSwings } from './DoorArt'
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
}

export function DmBoardDoors({ grid, walls, wallDoors, lights, showMarkers, onToggleDoor }: Props) {
  const swings = useDoorSwings()
  return (
    <>
      <DoorArtLayer grid={grid} doors={wallDoors} swings={swings} onToggleDoor={showMarkers ? undefined : onToggleDoor} />
      {showMarkers && <WallsOverlay grid={grid} walls={walls} wallDoors={wallDoors} lights={lights} onToggleDoor={onToggleDoor} swings={swings} />}
    </>
  )
}
