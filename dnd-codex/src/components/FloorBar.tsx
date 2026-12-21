import { useState } from 'react'
import type { Scene } from '../db/types'
import { updateScene } from '../db/repo'
import { floorName, floorsOf, planMoveFloor, planRemoveFloor } from '../lib/floors'

// The floor switcher (T-274): one row of floor buttons above the battle map, only when the
// map has two or more floors. Picking a floor opens that floor's map. If the DM was showing
// the old floor, players follow to the new one (the same push a door uses). "Manage floors"
// renames, reorders and removes floors.

export function FloorBar({ scene, scenes, onSwitch, onAddFloor }: {
  scene: Scene
  scenes: Scene[]
  onSwitch: (id: string) => void
  onAddFloor?: () => void
}) {
  const [managing, setManaging] = useState(false)
  const floors = floorsOf(scene, scenes)
  if (floors.length < 2) return null
  const btn = { minHeight: 44 }
  return (
    <div className="bm-floors" data-testid="floor-bar">
      <div className="bm-floor-tabs" role="group" aria-label="Floors of this map">
        {floors.map((f) => (
          <button
            key={f.id}
            type="button"
            className={`btn small${f.id === scene.id ? ' primary' : ''}`}
            style={btn}
            aria-pressed={f.id === scene.id}
            data-testid="floor-tab"
            onClick={() => f.id !== scene.id && onSwitch(f.id)}
          >
            {floorName(f, floors)}
          </button>
        ))}
        {onAddFloor && (
          <button type="button" className="btn small" style={btn} onClick={onAddFloor} data-testid="floor-add">+ Floor</button>
        )}
        <button type="button" className="btn small ghost" style={btn} aria-expanded={managing} onClick={() => setManaging((m) => !m)} data-testid="floor-manage">
          {managing ? 'Done' : 'Manage floors'}
        </button>
      </div>
      {managing && (
        <div className="bm-floor-manage" data-testid="floor-manage-list">
          {floors.map((f, i) => (
            <div className="bm-floor-row" key={`${f.id}-${floorName(f, floors)}`}>
              <input
                className="input"
                aria-label={`Name of floor ${i + 1}`}
                data-testid="floor-name"
                defaultValue={floorName(f, floors)}
                maxLength={40}
                onBlur={(e) => {
                  const v = e.target.value.trim()
                  if (v && v !== floorName(f, floors)) void updateScene(f.id, { floorLabel: v })
                  else e.target.value = floorName(f, floors)
                }}
              />
              <button type="button" className="btn small" style={btn} disabled={i === 0} aria-label={`Move ${floorName(f, floors)} up`} data-testid="floor-up"
                onClick={() => save(planMoveFloor(floors, f.id, -1))}>↑</button>
              <button type="button" className="btn small" style={btn} disabled={i === floors.length - 1} aria-label={`Move ${floorName(f, floors)} down`} data-testid="floor-down"
                onClick={() => save(planMoveFloor(floors, f.id, 1))}>↓</button>
              <button type="button" className="btn small danger" style={btn} data-testid="floor-remove"
                title="The map stays. It just stops being a floor of this building."
                onClick={() => { for (const p of planRemoveFloor(floors, f.id)) void updateScene(p.id, p.patch) }}>Remove</button>
            </div>
          ))}
          <p className="faint" style={{ fontSize: 12, margin: '4px 0 0' }}>Remove takes a map out of this building. The map itself is not deleted.</p>
        </div>
      )}
    </div>
  )

  function save(plan: { id: string; floorOrder: number }[] | null) {
    for (const p of plan ?? []) void updateScene(p.id, { floorOrder: p.floorOrder })
  }
}
