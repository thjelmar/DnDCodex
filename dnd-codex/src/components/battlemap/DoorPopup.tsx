import type { Id, SceneToken } from '../../db/types'
import { doorLinkPatch, doorLinkState } from '../../lib/doorToken'

/**
 * What a door's pop-up on the board shows in place of the combat controls (T-237): the map
 * it leads to with a button to open it, or a picker when it leads nowhere. DM screens only.
 */
export function DoorPopup({
  door,
  sceneId,
  scenes,
  onLink,
  onOpen,
}: {
  door: SceneToken
  sceneId: Id
  scenes: { id: Id; name: string }[]
  onLink: (patch: Pick<SceneToken, 'doorSceneId'>) => void
  /** Omitted in Run mode, where doors don't open. */
  onOpen?: () => void
}) {
  const state = doorLinkState(door, sceneId, scenes.map((s) => s.id))
  const others = scenes.filter((s) => s.id !== sceneId)
  if (state === 'ok') {
    const name = scenes.find((s) => s.id === door.doorSceneId)?.name.trim() || 'Untitled map'
    return (
      <div className="bm-door-pop" data-testid="door-popup">
        <p data-testid="door-popup-target">
          <span className="faint">Leads to</span> <strong>{name}</strong>
        </p>
        {onOpen ? (
          <button type="button" className="btn small primary" data-testid="door-popup-open" onClick={onOpen}>
            Open map
          </button>
        ) : (
          <p className="faint">Open doors from the Battle Map tab.</p>
        )}
      </div>
    )
  }
  return (
    <div className="bm-door-pop" data-testid="door-popup">
      <p className="faint" data-testid="door-popup-target">
        {state === 'missing' ? 'The map this door led to is gone.' : 'This door isn’t linked to a map.'}
      </p>
      {others.length > 0 ? (
        <select className="select" data-testid="door-popup-link" aria-label="Link this door to a map" value="" onChange={(e) => onLink(doorLinkPatch(sceneId, e.target.value))}>
          <option value="">Link to a map…</option>
          {others.map((s) => (
            <option key={s.id} value={s.id}>{s.name}</option>
          ))}
        </select>
      ) : (
        <p className="faint">Make another map, then link this door to it.</p>
      )}
    </div>
  )
}
