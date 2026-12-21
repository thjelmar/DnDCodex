import { useRef, useState } from 'react'
import type { Scene } from '../db/types'
import {
  DD2VTT_LARGE_MESSAGE, DD2VTT_TOO_BIG_MESSAGE, dd2vttSizeCheck, describeDd2vtt, parseDd2vtt, type Dd2vttMap,
} from '../lib/dd2vtt'
import { createSceneFromDd2vtt, createScenesFromDd2vttLevels, nameFromFile } from '../lib/dd2vttImport'
import { formatBytes } from '../lib/image'
import { floorsOf, planAddFloor } from '../lib/floors'
import { updateScene } from '../db/repo'
import { SidePanel } from './SidePanel'

// "Import Dungeondraft map" (T-246): pick a .dd2vtt file, see what is in it, then make a new battle map.

type Stage = 'idle' | 'reading' | 'ready' | 'converting' | 'saving'
const STAGE_TEXT: Record<string, string> = {
  reading: 'Reading file…',
  converting: 'Converting the picture…',
  saving: 'Saving the map…',
}

/** The panel and the opener for the battle map screens, shaped like `useFromMyMaps`. */
export function useDd2vttImport(campaignId: string, onAdded: (scene: Scene, note?: string) => void, floorCtx?: FloorContext | null) {
  const [isOpen, setOpen] = useState(false)
  const [asFloor, setAsFloor] = useState(false)
  const panel = isOpen ? (
    <SidePanel title="Import Dungeondraft map" onClose={() => setOpen(false)}>
      <Dd2vttImportPanel
        campaignId={campaignId}
        floorCtx={floorCtx}
        startAsFloor={asFloor}
        onAdded={(scene, note) => {
          onAdded(scene, note)
          setOpen(false)
        }}
      />
    </SidePanel>
  ) : null
  return {
    open: () => { setAsFloor(false); setOpen(true) },
    /** Opens the panel set to add the file as another floor of the open map (T-274). */
    openAsFloor: () => { setAsFloor(true); setOpen(true) },
    panel,
  }
}

/** The open map and all the campaign maps, so an import can join the open map as a floor. */
export interface FloorContext { scene: Scene; scenes: Scene[] }

export function Dd2vttImportPanel({ campaignId, onAdded, floorCtx, startAsFloor = false }: {
  campaignId: string
  /** `scene` is the one to show; `note` says what was added when the file had several floors. */
  onAdded: (scene: Scene, note?: string) => void
  floorCtx?: FloorContext | null
  startAsFloor?: boolean
}) {
  const fileRef = useRef<HTMLInputElement>(null)
  const [stage, setStage] = useState<Stage>('idle')
  const [error, setError] = useState<string | null>(null)
  const [notes, setNotes] = useState<string[]>([])
  const [map, setMap] = useState<Dd2vttMap | null>(null)
  const [name, setName] = useState('')
  const [withWalls, setWithWalls] = useState(true)
  const [withLights, setWithLights] = useState(true)
  const [asFloor, setAsFloor] = useState(startAsFloor && !!floorCtx)
  const [floorName, setFloorName] = useState('')

  async function pick(file: File | undefined) {
    if (!file) return
    setError(null)
    setNotes([])
    setMap(null)
    const size = dd2vttSizeCheck(file.size)
    if (size === 'refuse') {
      setError(DD2VTT_TOO_BIG_MESSAGE)
      return
    }
    if (size === 'warn') setNotes([`${DD2VTT_LARGE_MESSAGE} (${formatBytes(file.size)})`])
    setStage('reading')
    try {
      const text = await file.text()
      const r = parseDd2vtt(text)
      if (!r.ok) {
        setError(r.error)
        setStage('idle')
        return
      }
      setMap(r.map)
      setName(nameFromFile(file.name))
      setNotes((n) => [...n, ...r.map.warnings])
      setStage('ready')
    } catch {
      setError('Could not read that file. Try again, or export it from Dungeondraft once more.')
      setStage('idle')
    } finally {
      if (fileRef.current) fileRef.current.value = ''
    }
  }

  async function run() {
    if (!map) return
    setError(null)
    try {
      const use: Dd2vttMap = {
        ...map,
        walls: withWalls ? map.walls : [],
        wallDoors: withWalls ? map.wallDoors : [],
        lights: withLights ? map.lights : [],
      }
      if (map.levels) {
        const lv = map.levels.map((m) => ({ ...m, walls: withWalls ? m.walls : [], wallDoors: withWalls ? m.wallDoors : [], lights: withLights ? m.lights : [] }))
        // Joining an open map: the new floors go after the ones it has, in the file's order.
        const plan = asFloor && floorCtx ? planAddFloor(floorCtx.scene, floorCtx.scenes, '') : null
        const made = await createScenesFromDd2vttLevels(
          campaignId, name.trim() || 'Imported map', lv, (step) => setStage(step),
          plan ? { floorGroupId: plan.newFloor.floorGroupId, firstOrder: plan.newFloor.floorOrder } : undefined,
        )
        if (plan?.currentPatch && floorCtx) await updateScene(floorCtx.scene.id, plan.currentPatch)
        onAdded(made[0], `Added ${made.length} floors: ${lv.map((m, i) => m.levelName || `Floor ${i + 1}`).join(', ')}. Showing ${lv[0].levelName || 'Floor 1'}. Players don't see them until you press Show to players.`)
        return
      }
      let floor
      let patchCurrent: ReturnType<typeof planAddFloor>['currentPatch'] = null
      if (asFloor && floorCtx) {
        const plan = planAddFloor(floorCtx.scene, floorCtx.scenes, floorName)
        floor = plan.newFloor
        patchCurrent = plan.currentPatch
      }
      const scene = await createSceneFromDd2vtt(campaignId, name.trim() || 'Imported map', use, setStage, floor)
      // The open map joins the group only once the new floor is saved, so a failed import leaves it alone.
      if (patchCurrent && floorCtx) await updateScene(floorCtx.scene.id, patchCurrent)
      onAdded(scene)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not import that map.')
      setStage('ready')
    }
  }

  const floorCount = floorCtx ? floorsOf(floorCtx.scene, floorCtx.scenes).length : 0
  const busy = stage === 'reading' || stage === 'converting' || stage === 'saving'
  const parts = map ? (map.levels ?? [map]) : []
  const hasGeometry = parts.some((m) => m.walls.length > 0 || m.wallDoors.length > 0)
  const hasLights = parts.some((m) => m.lights.length > 0)
  return (
    <div data-testid="dd2vtt-import">
      <p className="faint" style={{ fontSize: 13 }}>
        In Dungeondraft, choose File, Export, Universal VTT. Then pick that <strong>.dd2vtt</strong> file here. Players don't see
        the new map until you press Show to players, and they never see its walls or lights. Players do see the pictures of animated doors, open or closed.
      </p>
      <input ref={fileRef} type="file" accept=".dd2vtt,.json,application/json" hidden data-testid="dd2vtt-file" onChange={(e) => pick(e.target.files?.[0])} />
      <button className="btn" disabled={busy} onClick={() => fileRef.current?.click()} style={{ minHeight: 44 }}>
        Choose .dd2vtt file
      </button>
      {busy && <p role="status" className="faint" data-testid="dd2vtt-progress">{STAGE_TEXT[stage]}</p>}
      {error && <p role="alert" className="error" data-testid="dd2vtt-error">{error}</p>}
      {notes.map((n) => <p key={n} className="faint" data-testid="dd2vtt-note">{n}</p>)}
      {map && stage !== 'reading' && (
        <div style={{ marginTop: 12 }}>
          <p data-testid="dd2vtt-summary"><strong>{describeDd2vtt(map)}</strong></p>
          {map.levels && (
            <ul data-testid="dd2vtt-levels" className="faint" style={{ fontSize: 13 }}>
              {map.levels.map((m, i) => <li key={i}>{m.levelName}: {describeDd2vtt(m)}</li>)}
            </ul>
          )}
          {floorCtx && (
            <div role="radiogroup" aria-label="Where this file goes" data-testid="dd2vtt-where">
              <label className="check" style={{ display: 'flex', gap: 8, minHeight: 44, alignItems: 'center' }}>
                <input type="radio" name="dd2vtt-where" checked={!asFloor} disabled={busy} onChange={() => setAsFloor(false)} /> A new battle map
              </label>
              <label className="check" style={{ display: 'flex', gap: 8, minHeight: 44, alignItems: 'center' }}>
                <input type="radio" name="dd2vtt-where" data-testid="dd2vtt-as-floor" checked={asFloor} disabled={busy} onChange={() => setAsFloor(true)} /> Another floor of “{floorCtx.scene.name || 'this map'}” ({floorCount} now){map.levels ? `, after the floors it has` : ''}
              </label>
              {asFloor && !map.levels && (
                <div className="field">
                  <label htmlFor="dd2vtt-floor">Floor name</label>
                  <input id="dd2vtt-floor" className="input" data-testid="dd2vtt-floor-name" value={floorName} maxLength={40} placeholder="Floor 2" disabled={busy} onChange={(e) => setFloorName(e.target.value)} />
                </div>
              )}
            </div>
          )}
          <div className="field">
            <label htmlFor="dd2vtt-name">Name</label>
            <input id="dd2vtt-name" className="input" value={name} maxLength={80} disabled={busy} onChange={(e) => setName(e.target.value)} />
          </div>
          {hasGeometry && (
            <label className="check" style={{ display: 'flex', gap: 8, minHeight: 44, alignItems: 'center' }}>
              <input type="checkbox" checked={withWalls} disabled={busy} onChange={(e) => setWithWalls(e.target.checked)} /> Import walls and doors
            </label>
          )}
          {hasLights && (
            <>
              <label className="check" style={{ display: 'flex', gap: 8, minHeight: 44, alignItems: 'center' }}>
                <input type="checkbox" checked={withLights} disabled={busy} onChange={(e) => setWithLights(e.target.checked)} /> Import lights
              </label>
              <p className="faint" style={{ fontSize: 12 }}>
                {map.bakedLighting ? 'These lights are already painted into the picture. ' : ''}Imported lights start switched off.
              </p>
            </>
          )}
          {!hasGeometry && !hasLights && (
            <p className="faint" style={{ fontSize: 12 }}>You can draw walls later with the wall tool.</p>
          )}
          <button className="btn primary" disabled={busy} onClick={run} data-testid="dd2vtt-go" style={{ minHeight: 44 }}>
            {map.levels ? `Import ${map.levels.length} floors` : asFloor ? 'Import as a floor' : 'Import map'}
          </button>
        </div>
      )}
    </div>
  )
}
