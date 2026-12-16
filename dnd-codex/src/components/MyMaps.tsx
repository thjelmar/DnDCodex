import { useEffect, useId, useRef, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { Link } from 'react-router-dom'
import { useAuth } from '../auth/AuthProvider'
import { db } from '../db/db'
import type { MyMap, MyMapImage, Scene, SceneGrid } from '../db/types'
import { addMyMapToCampaign, myMapsAvailable, syncMyMapImages } from '../lib/myMaps'
import { SidePanel } from './SidePanel'
import { round2 } from '../lib/tabletop'
import { Icon } from './Icon'
import { NumberField } from './NumberField'

// The pieces of "My maps" (T-231) shared by the Tools page and the battle map's side panel.

/** The saved maps with this device's images, fetching and sending images as needed. */
export function useMyMaps() {
  const { user } = useAuth()
  const userId = user?.id ?? null
  const maps = useLiveQuery(() => db.myMaps.toArray().then((ms) => ms.sort((a, b) => a.name.localeCompare(b.name))), [])
  const images = useLiveQuery(
    () => db.myMapImages.toArray().then((all) => new Map<string, MyMapImage>(all.map((i) => [i.id, i]))),
    [],
  )
  const ids = maps?.map((m) => m.id).join()
  useEffect(() => {
    if (userId) void syncMyMapImages(userId)
  }, [userId, ids])
  return { maps, images, userId }
}

/** What a list row says under a map's name. */
export function myMapNote(map: MyMap, image: MyMapImage | undefined, userId: string | null): string {
  const size = `${Math.round(map.width / map.grid.cellPx)} × ${Math.round(map.height / map.grid.cellPx)} squares`
  if (!image) return `${size} · Image not on this device yet`
  if (userId && image.uploadedFor !== userId) return `${size} · Only on this device so far`
  return size
}

export function MyMapThumb({ image }: { image: MyMapImage | undefined }) {
  return image ? (
    <img src={image.thumbUrl} alt="" />
  ) : (
    <span className="mymaps-noimage" aria-hidden>
      <Icon name="image" size={28} strokeWidth={1.4} />
    </span>
  )
}

/** Name and grid fields with the grid drawn over the map, so it can be lined up by eye. */
export function MyMapFields({
  dataUrl,
  width,
  height,
  name,
  grid,
  onName,
  onGrid,
}: {
  dataUrl: string | null
  width: number
  height: number
  name: string
  grid: SceneGrid
  onName: (name: string) => void
  onGrid: (grid: SceneGrid) => void
}) {
  const uid = useId()
  const set = (patch: Partial<SceneGrid>) => onGrid({ ...grid, ...patch })
  const line = Math.max(1, width / 700)
  return (
    <>
      <div className="field">
        <label htmlFor={`${uid}-name`}>Name</label>
        <input id={`${uid}-name`} className="input" value={name} maxLength={80} onChange={(e) => onName(e.target.value)} />
      </div>
      {dataUrl && (
        <svg className="mymaps-preview" viewBox={`0 0 ${width} ${height}`} role="img" aria-label="The map with its grid">
          <image href={dataUrl} width={width} height={height} />
          {grid.show && grid.cellPx >= 8 && (
            <>
              <defs>
                <pattern id={`${uid}-grid`} x={grid.offsetX} y={grid.offsetY} width={grid.cellPx} height={grid.cellPx} patternUnits="userSpaceOnUse">
                  <path d={`M ${grid.cellPx} 0 L 0 0 0 ${grid.cellPx}`} fill="none" stroke={grid.color} strokeOpacity={0.7} strokeWidth={line * 2} />
                </pattern>
              </defs>
              <rect width={width} height={height} fill={`url(#${uid}-grid)`} />
            </>
          )}
        </svg>
      )}
      <div className="mymaps-grid-fields">
        <label>
          Squares across
          <NumberField value={round2(width / grid.cellPx)} min={1} max={Math.floor(width / 8)} decimals={2} ariaLabel="Squares across" onChange={(v) => v != null && v > 0 && set({ cellPx: round2(width / v) })} />
        </label>
        <label>
          Square size (px)
          <NumberField value={grid.cellPx} min={8} max={1000} step={0.1} decimals={2} ariaLabel="Square size in pixels" onChange={(v) => v != null && v > 0 && set({ cellPx: v })} />
        </label>
        <label>
          Shift right (px)
          <NumberField value={grid.offsetX} min={-1000} max={1000} step={0.5} decimals={2} ariaLabel="Grid offset X" onChange={(v) => v != null && set({ offsetX: v })} />
        </label>
        <label>
          Shift down (px)
          <NumberField value={grid.offsetY} min={-1000} max={1000} step={0.5} decimals={2} ariaLabel="Grid offset Y" onChange={(v) => v != null && set({ offsetY: v })} />
        </label>
      </div>
      <label className="library-check">
        <input type="checkbox" checked={grid.show} onChange={(e) => set({ show: e.target.checked })} />
        <span>Show grid lines (turn off if the map already has them)</span>
      </label>
    </>
  )
}

/**
 * "From My maps" on a battle map, for the Battle Map tab and Run mode. `open` is what the editor's
 * `onFromMyMaps` takes (undefined in the demo), `panel` renders the picker, and `startFullScreen`
 * says whether the copy's editor should open in full screen because the DM picked it from there.
 */
export function useFromMyMaps(campaignId: string, shownId: string | undefined, onAdded: (scene: Scene) => void) {
  const [isOpen, setOpen] = useState(false)
  // Adding a map from full screen stays in full screen: the open editor hands it to the copy's editor.
  const handOff = useRef<(() => void) | null>(null)
  const [startFullFor, setStartFullFor] = useState<string | null>(null)
  useEffect(() => {
    if (startFullFor && shownId === startFullFor) setStartFullFor(null)
  }, [startFullFor, shownId])

  const open = myMapsAvailable()
    ? (keepFullScreen: (() => void) | null = null) => {
        handOff.current = keepFullScreen
        setOpen(true)
      }
    : undefined
  const close = () => {
    handOff.current = null
    setOpen(false)
  }
  const panel = isOpen ? (
    <SidePanel title="From My maps" onClose={close}>
      <MyMapsPicker
        campaignId={campaignId}
        onAdded={(scene) => {
          if (handOff.current) {
            handOff.current()
            setStartFullFor(scene.id)
          }
          onAdded(scene)
          close()
        }}
      />
    </SidePanel>
  ) : null

  return { open, panel, startFullScreen: (sceneId: string) => startFullFor === sceneId }
}

/** The battle map's "From My maps" panel: one click copies a saved map into the campaign. */
export function MyMapsPicker({ campaignId, onAdded }: { campaignId: string; onAdded: (scene: Scene) => void }) {
  const { maps, images, userId } = useMyMaps()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function pick(map: MyMap) {
    setBusy(true)
    setError(null)
    try {
      onAdded(await addMyMapToCampaign(map.id, campaignId, userId))
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not add that map.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div data-testid="mymaps-picker">
      <p className="faint" style={{ fontSize: 13 }}>
        Choosing a map adds a copy to this campaign. Players don't see it until you press Show to players.{' '}
        <Link to="/tools/mymaps">Manage My maps</Link>
      </p>
      {error && <p role="alert" style={{ color: 'var(--danger)', fontSize: 13 }}>{error}</p>}
      {maps?.length === 0 && <p className="faint">You haven't saved any maps yet.</p>}
      <div className="library-grid">
        {maps?.map((m) => (
          <button key={m.id} type="button" className="library-card" data-testid="mymaps-pick" disabled={busy} onClick={() => pick(m)}>
            <MyMapThumb image={images?.get(m.id)} />
            <span className="library-card-body">
              <strong>{m.name}</strong>
              <span className="faint" style={{ fontSize: 12 }}>{myMapNote(m, images?.get(m.id), userId)}</span>
            </span>
          </button>
        ))}
      </div>
    </div>
  )
}
