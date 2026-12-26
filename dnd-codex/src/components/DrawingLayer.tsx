import type { SceneDrawing, SceneGrid } from '../db/types'
import { drawingPath } from '../lib/drawings'

// The marks the Game Master draws on a battle map (T-268). Drawn over the grid and under
// tokens, fog and darkness. Each line has a soft casing so it reads on any map art.

export function DrawingLayer({ drawings, grid }: { drawings: SceneDrawing[]; grid: SceneGrid }) {
  return (
    <g className="tabletop-drawings" pointerEvents="none" fill="none" strokeLinecap="round" strokeLinejoin="round">
      {drawings.map((d) => {
        const path = drawingPath(d, grid)
        const width = d.width * grid.cellPx
        return (
          <g key={d.id} data-testid="drawing" data-shape={d.shape}>
            <path d={path} stroke={d.color === '#111827' ? 'rgba(255, 255, 255, 0.5)' : 'rgba(0, 0, 0, 0.45)'} strokeWidth={width * 1.5} />
            <path d={path} stroke={d.color} strokeWidth={width} />
          </g>
        )
      })}
    </g>
  )
}
