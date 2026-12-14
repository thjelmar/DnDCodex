import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db/db'
import { createNote, updateNote, deleteNote } from '../db/repo'
import { useCampaign } from './CampaignLayout'
import { RichTextEditor } from '../components/RichTextEditor'
import { Backlinks } from '../components/Backlinks'
import { TagInput, TagChips } from '../components/TagInput'
import { useConfirm } from '../components/ConfirmDialog'
import { ShareControl } from '../components/ShareControl'
import { MasterDetail } from '../components/MasterDetail'
import { Icon } from '../components/Icon'
import type { Note } from '../db/types'

const EXAMPLE_TITLES = ['History', 'Gods', 'Factions', 'Legends', 'House rules', 'Plot hooks']

export function NotesPage() {
  const campaign = useCampaign()
  const notes = useLiveQuery(
    () => db.notes.where('campaignId').equals(campaign.id).sortBy('title'),
    [campaign.id],
  )

  const [searchParams] = useSearchParams()
  const sel = searchParams.get('sel')
  const [selectedId, setSelectedId] = useState<string | null>(() => sel)
  useEffect(() => {
    if (sel) setSelectedId(sel)
  }, [sel])
  const selected = notes?.find((n) => n.id === selectedId) ?? null

  async function add() {
    const n = await createNote(campaign.id, {}, { draft: true })
    setSelectedId(n.id)
  }

  // Opens the note with this title, or starts it. Wiki links resolve by title,
  // so avoid making a second "History" note.
  async function openExample(title: string) {
    const existing = notes?.find((n) => n.title.trim().toLowerCase() === title.toLowerCase())
    const n = existing ?? (await createNote(campaign.id, { title }, { draft: true }))
    setSelectedId(n.id)
  }

  // What the page is for. Shown in one place at a time: on its own while there
  // are no notes, and in the empty detail pane after that.
  const intro = (
    <div className="empty">
      <div className="big"><Icon name="book" size={40} strokeWidth={1.4} /></div>
      <p>
        World notes hold anything about your world that isn’t an NPC, location or item. Start one
        from an example:
      </p>
      <div className="row" style={{ flexWrap: 'wrap', justifyContent: 'center' }}>
        {EXAMPLE_TITLES.map((title) => (
          <button key={title} className="btn small" onClick={() => openExample(title)}>
            {title}
          </button>
        ))}
      </div>
      {notes?.length === 0 && (
        <button className="btn primary" style={{ marginTop: 20 }} onClick={add}>
          <Icon name="plus" size={15} color="inherit" /> New Note
        </button>
      )}
    </div>
  )

  if (notes?.length === 0) return intro

  return (
    <MasterDetail
      selected={!!selected}
      onBack={() => setSelectedId(null)}
      backLabel="All notes"
      list={
        <>
          <button className="btn primary" style={{ width: '100%', marginBottom: 12 }} onClick={add}>
            <Icon name="plus" size={15} color="inherit" /> New Note
          </button>
          {notes?.map((n) => (
            <div
              key={n.id}
              className="list-row"
              style={{
                cursor: 'pointer',
                flexDirection: 'column',
                alignItems: 'flex-start',
                gap: 6,
                borderColor: n.id === selectedId ? 'var(--accent)' : undefined,
              }}
              onClick={() => setSelectedId(n.id)}
            >
              <div className="title">{n.title}</div>
              <TagChips campaignId={campaign.id} tags={n.tags} size="small" />
            </div>
          ))}
        </>
      }
      detail={
        selected ? (
          <NoteEditor key={selected.id} note={selected} onDelete={() => setSelectedId(null)} />
        ) : (
          intro
        )
      }
    />
  )
}

function NoteEditor({ note, onDelete }: { note: Note; onDelete: () => void }) {
  const confirm = useConfirm()
  const [title, setTitle] = useState(note.title)
  const [tags, setTags] = useState(note.tags)
  const [body, setBody] = useState(note.body)

  useEffect(() => {
    const t = setTimeout(() => {
      updateNote(note.id, { title, tags, body })
    }, 500)
    return () => clearTimeout(t)
  }, [title, tags, body, note.id])

  return (
    <div>
      <div className="share-bar">
        <ShareControl campaignId={note.campaignId} kind="note" entity={note} />
      </div>
      <div className="field">
        <label>Title</label>
        <input className="input" value={title} onChange={(e) => setTitle(e.target.value)} />
      </div>
      <div className="field">
        <label>Tags</label>
        <TagInput campaignId={note.campaignId} tags={tags} onChange={setTags} />
      </div>

      <RichTextEditor
        campaignId={note.campaignId}
        value={body}
        onChange={setBody}
        label="Body"
        placeholder="Write freely. Use the toolbar, [[wiki links]], and images."
        minHeight={220}
        revealNeedsConfirm={note.sharedWithPlayers === true}
        shareable
      />

      <label className="muted" style={{ fontSize: 13, fontWeight: 500, marginTop: 14, display: 'block' }}>
        Linked from
      </label>
      <div style={{ marginTop: 8 }}>
        <Backlinks campaignId={note.campaignId} kind="note" id={note.id} name={title} />
      </div>

      <div className="row between" style={{ marginTop: 18 }}>
        <span className="faint" style={{ fontSize: 12 }}>Autosaves as you type.</span>
        <button
          className="btn danger small"
          onClick={async () => {
            if (
              await confirm({
                title: 'Delete note?',
                message: (
                  <>
                    Delete <strong>{note.title}</strong>? This can't be undone.
                  </>
                ),
                confirmLabel: 'Delete',
                danger: true,
              })
            ) {
              await deleteNote(note.id)
              onDelete()
            }
          }}
        >
          Delete note
        </button>
      </div>
    </div>
  )
}
