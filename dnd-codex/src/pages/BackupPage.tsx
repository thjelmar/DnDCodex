import { useEffect, useRef, useState } from 'react'
import { Icon } from '../components/Icon'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db/db'
import { importSnapshot } from '../db/repo'
import { downloadBackup } from '../lib/backupExport'
import { BACKUP_REMINDER_DAYS, getPersistState, persistStatusText, requestPersist, type PersistState } from '../lib/storagePersist'
import { downloadText, readFileAsText } from '../lib/download'
import { sessionsToICS } from '../lib/calendar'
import { todayISODate } from '../lib/format'
import { useConfirm } from '../components/ConfirmDialog'
import { useAuth } from '../auth/AuthProvider'
import { useSync } from '../auth/SyncProvider'
import { canSeeMyMap } from '../lib/accountScope'

export function BackupPage() {
  const confirm = useConfirm()
  const { user } = useAuth()
  const userId = user?.id ?? null
  // Saved maps of an account that isn't signed in: not backed up, so say so (T-240).
  const hiddenMaps = useLiveQuery(() => db.myMaps.filter((m) => !canSeeMyMap(m, userId)).count(), [userId])
  const { status, repair } = useSync()
  const [toast, setToast] = useState<string | null>(null)
  const [importMode, setImportMode] = useState<'replace' | 'merge'>('merge')
  const [repairing, setRepairing] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)
  const [persist, setPersist] = useState<PersistState | null>(null)
  const [asking, setAsking] = useState(false)

  useEffect(() => {
    let live = true
    void getPersistState().then((s) => {
      if (live) setPersist(s)
    })
    return () => {
      live = false
    }
  }, [])

  async function handleAskPersist() {
    setAsking(true)
    try {
      const s = await requestPersist()
      setPersist(s)
      flash(s === 'persisted' ? 'Protected storage is on.' : 'Your browser said no this time.')
    } finally {
      setAsking(false)
    }
  }

  const counts = useLiveQuery(async () => {
    const [campaigns, sessions, npcs, locations, items, notes, playerNotes, tables, images, characters] = await Promise.all([
      db.campaigns.count(),
      db.sessions.count(),
      db.npcs.count(),
      db.locations.count(),
      db.items.count(),
      db.notes.count(),
      db.playerNotes.count(),
      db.rollTables.count(),
      db.images.count(),
      db.characters.count(),
    ])
    return { campaigns, sessions, npcs, locations, items, notes, playerNotes, tables, images, characters }
  }, [])

  function flash(msg: string) {
    setToast(msg)
    setTimeout(() => setToast(null), 2600)
  }

  async function handleExport() {
    const missing = await downloadBackup(userId)
    flash(
      missing
        ? `Backup downloaded, without the image for ${missing} saved map${missing === 1 ? '' : 's'} (not on this device).`
        : 'Backup downloaded.',
    )
  }

  async function handleImportFile(file: File) {
    try {
      const text = await readFileAsText(file)
      const snapshot = JSON.parse(text)
      if (
        importMode === 'replace' &&
        !(await confirm({
          title: 'Replace all data?',
          message: 'This wipes everything currently stored and loads the backup instead. This cannot be undone.',
          confirmLabel: 'Replace',
          danger: true,
        }))
      ) {
        return
      }
      await importSnapshot(snapshot, importMode, userId)
      const others = (snapshot.myMaps ?? []).some((m: { ownerId?: string | null }) => m.ownerId && m.ownerId !== userId)
      flash(`Imported (${importMode}).${others ? ' Some maps belong to an account: sign in to it to see them.' : ''}`)
    } catch (err) {
      flash(err instanceof Error ? err.message : 'Import failed.')
    } finally {
      if (fileRef.current) fileRef.current.value = ''
    }
  }

  async function handleRepair() {
    setRepairing(true)
    try {
      const n = await repair()
      flash(n > 0 ? `Re-synced ${n} campaign${n === 1 ? '' : 's'} from the cloud.` : 'Nothing to re-sync.')
    } catch {
      flash('Repair failed — check your connection and try again.')
    } finally {
      setRepairing(false)
    }
  }

  async function handleCalendarExport() {
    const [sessions, campaigns] = await Promise.all([
      db.sessions.toArray(),
      db.campaigns.toArray(),
    ])
    if (sessions.length === 0) {
      flash('No sessions to export.')
      return
    }
    const byId = new Map(campaigns.map((c) => [c.id, c]))
    const ics = sessionsToICS(sessions, byId, new Date().toISOString())
    downloadText(`squonks-table-sessions-${todayISODate()}.ics`, ics, 'text/calendar')
    flash('Calendar file downloaded.')
  }

  return (
    <div className="content">
      <div className="page-header">
        <div>
          <h1 className="mb-0">Backup &amp; Data</h1>
          <div className="subtitle">Your data lives in this browser. Back it up regularly.</div>
        </div>
      </div>

      {counts && (
        <div className="row wrap" style={{ gap: 8, marginBottom: 24 }}>
          <span className="tag">{counts.campaigns} campaigns</span>
          <span className="tag">{counts.sessions} sessions</span>
          <span className="tag">{counts.npcs} NPCs</span>
          <span className="tag">{counts.locations} locations</span>
          <span className="tag">{counts.items} items</span>
          <span className="tag">{counts.notes} world notes</span>
          <span className="tag">{counts.playerNotes} player notes</span>
          <span className="tag">{counts.tables} roll tables</span>
          <span className="tag">{counts.images} images</span>
          <span className="tag">{counts.characters} in My characters</span>
        </div>
      )}

      {persist && (
        <div className="card" style={{ cursor: 'default', marginBottom: 16 }} data-testid="persist-status">
          <h3>Browser storage</h3>
          <div className="persist-status">
            <span className="tag" data-state={persist}>{persistStatusText(persist).label}</span>
          </div>
          <p className="muted">{persistStatusText(persist).detail}</p>
          {persist === 'not-persisted' && (
            <>
              <p className="muted">
                Browsers are more likely to agree after you bookmark the site or install it as an app.
              </p>
              <button className="btn" onClick={handleAskPersist} disabled={asking}>
                {asking ? 'Asking…' : 'Ask the browser again'}
              </button>
            </>
          )}
          <p className="muted" style={{ marginTop: 12, marginBottom: 0 }}>
            If your campaigns are stored only in this browser, the app reminds you to back up when your last
            backup is more than {BACKUP_REMINDER_DAYS} days old.
          </p>
        </div>
      )}

      <div className="card" style={{ cursor: 'default', marginBottom: 16 }}>
        <h3>Export backup</h3>
        <p className="muted">
          Download your campaigns and library — campaigns, uploaded images, My characters, My maps,
          pinned campaigns, Daily Duel history and your Overview layout — as a single JSON file. Some
          things, such as the current fight, Run mode pins and device settings, aren't in the file.
          Keep it safe or commit it to your repo. (Images make the file larger, and each saved map adds
          about a third more than its image's size.)
        </p>
        {!!hiddenMaps && (
          <p className="muted" data-testid="backup-hidden-maps">
            Maps saved to an account you aren't signed in to aren't included. Sign in to back them up.
          </p>
        )}
        <button className="btn primary" onClick={handleExport}>
          <Icon name="download" size={14} style={{ verticalAlign: '-2px' }} /> Download JSON backup
        </button>
      </div>

      <div className="card" style={{ cursor: 'default', marginBottom: 16 }}>
        <h3>Import backup</h3>
        <p className="muted">Restore from a JSON backup file.</p>
        <div className="field" style={{ maxWidth: 320 }}>
          <label>Import mode</label>
          <select className="select" value={importMode} onChange={(e) => setImportMode(e.target.value as 'replace' | 'merge')}>
            <option value="merge">Merge (add / update by id)</option>
            <option value="replace">Replace (wipe, then load)</option>
          </select>
        </div>
        <input
          ref={fileRef}
          type="file"
          accept="application/json,.json"
          style={{ display: 'none' }}
          onChange={(e) => {
            const f = e.target.files?.[0]
            if (f) handleImportFile(f)
          }}
        />
        <button className="btn" onClick={() => fileRef.current?.click()}>
          <Icon name="upload" size={14} style={{ verticalAlign: '-2px' }} /> Choose backup file…
        </button>
      </div>

      <div className="card" style={{ cursor: 'default', marginBottom: 16 }}>
        <h3>Export sessions to calendar</h3>
        <p className="muted">
          Download an <code>.ics</code> file of all session dates, then import it into Google
          Calendar, Apple Calendar, or Outlook.
        </p>
        <button className="btn" onClick={handleCalendarExport}>
          <Icon name="calendar" size={14} style={{ verticalAlign: '-2px' }} /> Download .ics calendar
        </button>
      </div>

      <div className="card" style={{ cursor: 'default' }}>
        <h3><Icon name="cloud" size={18} style={{ verticalAlign: '-2px' }} /> Cloud sync</h3>
        <p className="muted">
          Sign in (bottom-left) and your campaigns sync automatically to your account, so your notes
          follow you across devices. Signed out, everything stays private in this browser — this JSON
          export is still your portable, offline backup.
        </p>
        {status.campaigns > 0 && (
          <>
            <p className="muted" style={{ marginBottom: 8 }}>
              Missing something that's on another device? Repair re-pulls every synced campaign from
              the cloud. It only adds back what's missing and never overwrites newer local edits.
            </p>
            <button className="btn" onClick={handleRepair} disabled={repairing || status.syncing}>
              {repairing ? 'Repairing…' : <><Icon name="tools" size={14} style={{ verticalAlign: '-2px' }} /> Repair sync (re-pull from cloud)</>}
            </button>
          </>
        )}
      </div>

      {toast && <div className="toast">{toast}</div>}
    </div>
  )
}
