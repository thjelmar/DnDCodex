import { useRef, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { useNavigate } from 'react-router-dom'
import { useConfirm } from '../components/ConfirmDialog'
import { Icon } from '../components/Icon'
import { Modal } from '../components/Modal'
import { MyMapFields, MyMapThumb, myMapNote, useMyMaps } from '../components/MyMaps'
import { db } from '../db/db'
import { createMyMap, updateMyMap } from '../db/repo'
import { hiddenMapsNote } from '../lib/backupWarning'
import type { MyMap, SceneGrid } from '../db/types'
import type { ProcessedImage } from '../lib/image'
import { addMyMapToCampaign, cleanGrid, makeMyMapThumb, myMapsAvailable, processMyMapFile, removeMyMap, syncMyMapImages } from '../lib/myMaps'
import { defaultGrid } from '../lib/tabletop'

/** Tools → My maps (T-231): the user's own battle maps, to prep ahead or pull up mid-session. */
export function MyMapsPage() {
  const { maps, hidden, images, userId } = useMyMaps()
  const fileRef = useRef<HTMLInputElement>(null)
  const [draft, setDraft] = useState<{ image: ProcessedImage; name: string } | null>(null)
  const [openId, setOpenId] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  if (!myMapsAvailable()) {
    return (
      <div className="content">
        <div className="empty" data-testid="mymaps-unavailable">
          <div className="big"><Icon name="image" size={40} strokeWidth={1.4} /></div>
          <p>My maps isn't part of the demo. Use the real site to upload your own maps.</p>
        </div>
      </div>
    )
  }

  async function choose(file: File | undefined) {
    if (!file) return
    setBusy(true)
    setError(null)
    try {
      const image = await processMyMapFile(file)
      setDraft({ image, name: file.name.replace(/\.[^.]+$/, '').slice(0, 80) })
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load that image.')
    } finally {
      setBusy(false)
      if (fileRef.current) fileRef.current.value = ''
    }
  }

  const open = maps?.find((m) => m.id === openId) ?? null

  return (
    <div className="content">
      <div className="page-header">
        <div>
          <h1 className="mb-0">My maps</h1>
          <div className="subtitle">
            Your own battle maps, not tied to a campaign. Only you can see them. Add one to a campaign to prep it,
            or open it from the Battle Map tab during a session.
            {!userId && ' Sign in to have them on your other devices.'}
          </div>
        </div>
        <button className="btn primary" disabled={busy} data-testid="mymaps-upload" onClick={() => fileRef.current?.click()}>
          <Icon name="upload" size={14} color="inherit" /> {busy ? 'Processing…' : 'Upload a map'}
        </button>
        <input ref={fileRef} type="file" accept="image/*" hidden data-testid="mymaps-file" onChange={(e) => choose(e.target.files?.[0])} />
      </div>
      {error && <p role="alert" style={{ color: 'var(--danger)', fontSize: 13 }}>{error}</p>}
      {maps?.length === 0 && <p className="faint">No maps yet. Upload an image to start.</p>}
      {hidden > 0 && <p className="faint" data-testid="mymaps-hidden">{hiddenMapsNote(hidden)}</p>}
      <div className="library-grid">
        {maps?.map((m) => (
          <button key={m.id} type="button" className="library-card" data-testid="mymaps-card" onClick={() => setOpenId(m.id)}>
            <MyMapThumb image={images?.get(m.id)} />
            <span className="library-card-body">
              <strong>{m.name}</strong>
              <span className="faint" style={{ fontSize: 12 }}>{myMapNote(m, images?.get(m.id), userId)}</span>
            </span>
          </button>
        ))}
      </div>
      {draft && (
        <NewMapModal
          userId={userId}
          image={draft.image}
          fileName={draft.name}
          onClose={() => setDraft(null)}
          onSaved={() => {
            setDraft(null)
            if (userId) void syncMyMapImages(userId)
          }}
        />
      )}
      {open && (
        <EditMapModal key={open.id} map={open} dataUrl={images?.get(open.id)?.dataUrl ?? null} userId={userId} onClose={() => setOpenId(null)} />
      )}
    </div>
  )
}

function NewMapModal({
  userId,
  image,
  fileName,
  onClose,
  onSaved,
}: {
  userId: string | null
  image: ProcessedImage
  fileName: string
  onClose: () => void
  onSaved: () => void
}) {
  const [name, setName] = useState(fileName)
  const [grid, setGrid] = useState<SceneGrid>(() => defaultGrid(image.width))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function save() {
    setBusy(true)
    setError(null)
    try {
      const { dataUrl, mime, width, height, bytes } = image
      await createMyMap(
        { name, mime, width, height, bytes, grid: cleanGrid(grid) },
        { dataUrl, thumbUrl: await makeMyMapThumb(dataUrl) },
        userId,
      )
      onSaved()
    } catch {
      setError("Couldn't save the map. This device may be out of storage space.")
      setBusy(false)
    }
  }

  return (
    <Modal
      title="New map"
      onClose={onClose}
      footer={
        <>
          <button className="btn" onClick={onClose}>Cancel</button>
          <button className="btn primary" disabled={busy} onClick={save} data-testid="mymaps-save">Save map</button>
        </>
      }
    >
      <MyMapFields dataUrl={image.dataUrl} width={image.width} height={image.height} name={name} grid={grid} onName={setName} onGrid={setGrid} />
      {error && <p role="alert" style={{ color: 'var(--danger)', fontSize: 13 }}>{error}</p>}
    </Modal>
  )
}

function EditMapModal({ map, dataUrl, userId, onClose }: { map: MyMap; dataUrl: string | null; userId: string | null; onClose: () => void }) {
  const confirm = useConfirm()
  const navigate = useNavigate()
  const [name, setName] = useState(map.name)
  const [grid, setGrid] = useState<SceneGrid>(map.grid)
  const [pick, setPick] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const campaigns = useLiveQuery(
    () => db.campaigns.orderBy('name').filter((c) => !c.archived && c.role !== 'player').toArray(),
    [],
  )
  const targetId = pick || campaigns?.[0]?.id || ''

  const save = () => updateMyMap(map.id, { name: name.trim() || map.name, grid: cleanGrid(grid) })

  async function addToCampaign() {
    setBusy(true)
    setError(null)
    try {
      await save() // the copy gets what is on screen
      const scene = await addMyMapToCampaign(map.id, targetId, userId)
      navigate(`/campaign/${targetId}/battlemap?sel=${scene.id}`)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not add that map.')
      setBusy(false)
    }
  }

  async function remove() {
    const ok = await confirm({
      title: 'Delete this map?',
      message: `“${map.name}” is removed from My maps. Campaigns you added it to keep their copy.`,
      confirmLabel: 'Delete',
      danger: true,
    })
    if (!ok) return
    await removeMyMap(map.id, userId)
    onClose()
  }

  return (
    <Modal
      title={map.name}
      onClose={onClose}
      footer={
        <>
          <button className="btn danger" onClick={remove} data-testid="mymaps-delete" style={{ marginRight: 'auto' }}>Delete</button>
          <button className="btn" onClick={onClose}>Cancel</button>
          <button className="btn primary" data-testid="mymaps-save" onClick={async () => { await save(); onClose() }}>Save changes</button>
        </>
      }
    >
      <MyMapFields dataUrl={dataUrl} width={map.width} height={map.height} name={name} grid={grid} onName={setName} onGrid={setGrid} />
      <div className="mymaps-add">
        <select className="select" aria-label="Campaign" data-testid="mymaps-campaign" value={targetId} onChange={(e) => setPick(e.target.value)}>
          {campaigns?.length === 0 && <option value="">No campaigns you run yet</option>}
          {campaigns?.map((c) => (
            <option key={c.id} value={c.id}>{c.name}</option>
          ))}
        </select>
        <button className="btn" disabled={!targetId || busy} data-testid="mymaps-add" onClick={addToCampaign}>
          {busy ? 'Adding…' : 'Add to campaign'}
        </button>
      </div>
      {error && <p role="alert" style={{ color: 'var(--danger)', fontSize: 13 }}>{error}</p>}
    </Modal>
  )
}
