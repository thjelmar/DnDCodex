import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db/db'
import { createNote, updateNote, deleteNote } from '../db/repo'
import { useCampaign } from './CampaignLayout'
import { RichTextEditor } from '../components/RichTextEditor'
import { Backlinks } from '../components/Backlinks'
import { TagInput } from '../components/TagInput'
import { useConfirm } from '../components/ConfirmDialog'
import { ShareControl } from '../components/ShareControl'
import { Icon } from '../components/Icon'
import { isDemo } from '../lib/demo'
import { loadTaggedEntities } from '../lib/entities'
import { htmlToText } from '../lib/richtext'
import { NOTE_EXAMPLES, boardTags, exampleTag, filterNotes, tagHue } from '../lib/noteBoard'
import type { Id, Note } from '../db/types'

const INTRO = 'World notes hold anything about your world that isn’t an NPC, location or item.'

type Example = (typeof NOTE_EXAMPLES)[number]

// A board of note cards (the "shelf"); opening one gives a wide writing page.
// Which note is open lives in `?sel=`, so links from elsewhere and the browser's
// back button both work.
export function NotesPage() {
  const campaign = useCampaign()
  const notes = useLiveQuery(
    () => db.notes.where('campaignId').equals(campaign.id).sortBy('title'),
    [campaign.id],
  )

  const [searchParams, setSearchParams] = useSearchParams()
  const location = useLocation()
  const navigate = useNavigate()
  const sel = searchParams.get('sel')
  const selected = notes?.find((n) => n.id === sel) ?? null
  const fromBoard = (location.state as { fromBoard?: boolean } | null)?.fromBoard === true

  const [query, setQuery] = useState('')
  const [tagPick, setTagPick] = useState<string | null>(null)
  const tags = useMemo(() => boardTags(notes ?? []), [notes])
  // A filter whose last note lost the tag falls back to "All".
  const tag = tagPick && tags.includes(tagPick) ? tagPick : null
  const shown = useMemo(() => filterNotes(notes ?? [], query, tag), [notes, query, tag])

  // Start a note page at the top, and come back to the same place on the board.
  const root = useRef<HTMLDivElement>(null)
  const boardScroll = useRef(0)
  const openId = selected?.id ?? null
  useLayoutEffect(() => {
    const scroller = root.current?.closest('.main')
    if (scroller) scroller.scrollTop = openId ? 0 : boardScroll.current
  }, [openId])

  function open(id: Id) {
    boardScroll.current = root.current?.closest('.main')?.scrollTop ?? 0
    setSearchParams({ sel: id }, { state: { fromBoard: true } })
  }
  /** Previous/next: swaps the open note without growing the browser history. */
  function step(id: Id) {
    setSearchParams({ sel: id }, { replace: true, state: location.state })
  }
  function back() {
    if (fromBoard) navigate(-1)
    else setSearchParams({}, { replace: true })
  }

  /** A new note has no tag or text to match, so show the whole board around it. */
  function openNew(id: Id) {
    setQuery('')
    setTagPick(null)
    open(id)
  }

  async function add() {
    const n = await createNote(campaign.id, {}, { draft: true })
    openNew(n.id)
  }

  // Opens the note with this title, or starts it with the matching tag. Wiki
  // links resolve by title, so avoid making a second "History" note.
  async function openExample(example: Example) {
    const existing = notes?.find((n) => n.title.trim().toLowerCase() === example.title.toLowerCase())
    if (existing) return open(existing.id)
    const inUse = (await loadTaggedEntities(campaign.id)).flatMap((e) => e.tags)
    const n = await createNote(
      campaign.id,
      { title: example.title, tags: [exampleTag(inUse, example.tags)] },
      { draft: true },
    )
    openNew(n.id)
  }

  if (!notes) return null

  if (selected) {
    // Previous and next follow the board's order, including its search and filter.
    const order = shown.some((n) => n.id === selected.id) ? shown : notes
    const at = order.findIndex((n) => n.id === selected.id)
    return (
      <div ref={root}>
        <NotePage
          key={selected.id}
          note={selected}
          onBack={back}
          onPrev={at > 0 ? () => step(order[at - 1].id) : undefined}
          onNext={at < order.length - 1 ? () => step(order[at + 1].id) : undefined}
        />
      </div>
    )
  }

  if (notes.length === 0) {
    return (
      <div ref={root} className="empty">
        <div className="big"><Icon name="book" size={40} strokeWidth={1.4} /></div>
        <p>{INTRO} Start one from an example:</p>
        <div className="lore-starters">
          {NOTE_EXAMPLES.map((e) => (
            <button
              key={e.title}
              className="lore-starter"
              style={{ '--tag-hue': e.hue } as CSSProperties}
              aria-label={e.title}
              onClick={() => openExample(e)}
            >
              <strong>{e.title}</strong>
              <span>{e.hint}</span>
            </button>
          ))}
        </div>
        <button className="btn primary" style={{ marginTop: 20 }} onClick={add}>
          <Icon name="plus" size={15} color="inherit" /> New Note
        </button>
      </div>
    )
  }

  return (
    <div ref={root}>
      <div className="lore-head">
        <div>
          <h2>
            World notes <span className="faint lore-count">{notes.length}</span>
          </h2>
          <p className="muted">{INTRO}</p>
        </div>
        <div className="lore-head-actions">
          <input
            type="search"
            className="input lore-search"
            aria-label="Search notes"
            placeholder="Search notes…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <button className="btn primary" onClick={add}>
            <Icon name="plus" size={15} color="inherit" /> New Note
          </button>
        </div>
      </div>

      {tags.length > 0 && (
        <div className="lore-filter" role="group" aria-label="Filter by tag">
          <button className="lore-chip" aria-pressed={!tag} onClick={() => setTagPick(null)}>
            All
          </button>
          {tags.map((t) => (
            <button
              key={t}
              className="lore-chip"
              style={{ '--tag-hue': tagHue(t) } as CSSProperties}
              aria-pressed={tag === t}
              onClick={() => setTagPick(tag === t ? null : t)}
            >
              <span className="lore-dot" aria-hidden />
              {t}
            </button>
          ))}
        </div>
      )}

      {shown.length === 0 ? (
        <div className="empty">
          <p>No notes match.</p>
          <button
            className="btn small"
            onClick={() => {
              setQuery('')
              setTagPick(null)
            }}
          >
            Show all notes
          </button>
        </div>
      ) : (
        <div className="lore-board">
          {shown.map((n) => (
            <NoteCardView key={n.id} note={n} onOpen={() => open(n.id)} />
          ))}
        </div>
      )}

      <div className="lore-more">
        <span className="faint">Start from an example:</span>
        {NOTE_EXAMPLES.map((e) => (
          <button
            key={e.title}
            className="btn small"
            aria-label={`Start from ${e.title}`}
            onClick={() => openExample(e)}
          >
            {e.title}
          </button>
        ))}
      </div>
    </div>
  )
}

function NoteCardView({ note, onOpen }: { note: Note; onOpen: () => void }) {
  // Only the start is shown, so there is no need to keep the whole text around.
  const excerpt = useMemo(() => htmlToText(note.body).slice(0, 280), [note.body])
  return (
    <div className="lore-card" onClick={onOpen}>
      {note.tags?.length > 0 && (
        <div className="lore-tags">
          {note.tags.map((t) => (
            <Link
              key={t}
              to={`/campaign/${note.campaignId}/tags?tag=${encodeURIComponent(t)}`}
              className="lore-tag"
              style={{ '--tag-hue': tagHue(t) } as CSSProperties}
              onClick={(e) => e.stopPropagation()}
            >
              {t}
            </Link>
          ))}
        </div>
      )}
      <h3>
        {/* The card is clickable; this button is what the keyboard reaches. */}
        <button type="button" className="lore-title">
          {note.title || '(untitled)'}
        </button>
      </h3>
      {excerpt ? <p className="lore-excerpt">{excerpt}</p> : <p className="lore-excerpt faint">Nothing written yet.</p>}
      <div className="lore-foot">
        {note.sharedWithPlayers ? (
          <span className="lore-shared">
            <Icon name="eye" size={13} color="currentColor" /> Shared with players
          </span>
        ) : (
          <span>
            <Icon name="lock" size={12} color="currentColor" /> DM only
          </span>
        )}
      </div>
    </div>
  )
}

function NotePage({
  note,
  onBack,
  onPrev,
  onNext,
}: {
  note: Note
  onBack: () => void
  onPrev?: () => void
  onNext?: () => void
}) {
  const confirm = useConfirm()
  const [title, setTitle] = useState(note.title)
  const [tags, setTags] = useState(note.tags)
  const [body, setBody] = useState(note.body)

  // What is typed but not yet saved. Leaving the page inside the autosave delay
  // saves it on the way out.
  const unsaved = useRef<Pick<Note, 'title' | 'tags' | 'body'> | null>(null)

  useEffect(() => {
    const t = setTimeout(() => {
      unsaved.current = null
      updateNote(note.id, { title, tags, body })
    }, 500)
    return () => clearTimeout(t)
  }, [title, tags, body, note.id])

  useEffect(
    () => () => {
      if (unsaved.current) void updateNote(note.id, unsaved.current)
    },
    [note.id],
  )

  function edit(patch: Partial<Pick<Note, 'title' | 'tags' | 'body'>>) {
    unsaved.current = { title, tags, body, ...unsaved.current, ...patch }
    if (patch.title !== undefined) setTitle(patch.title)
    if (patch.tags !== undefined) setTags(patch.tags)
    if (patch.body !== undefined) setBody(patch.body)
  }

  async function remove() {
    const ok = await confirm({
      title: 'Delete note?',
      message: (
        <>
          Delete <strong>{note.title}</strong>? This can't be undone.
        </>
      ),
      confirmLabel: 'Delete',
      danger: true,
    })
    if (!ok) return
    unsaved.current = null
    await deleteNote(note.id)
    onBack()
  }

  const page = (
    <div className="lore-page">
      <div className="lore-main">
        <input
          className="input lore-title-input"
          aria-label="Title"
          placeholder="Title"
          value={title}
          onChange={(e) => edit({ title: e.target.value })}
        />
        <div className="field">
          <label>Tags</label>
          <TagInput campaignId={note.campaignId} tags={tags} onChange={(t) => edit({ tags: t })} />
        </div>
        <RichTextEditor
          campaignId={note.campaignId}
          value={body}
          onChange={(b) => edit({ body: b })}
          label="Body"
          placeholder="Write freely. Use the toolbar, [[wiki links]], and images."
          minHeight={360}
          revealNeedsConfirm={note.sharedWithPlayers === true}
          shareable
        />
      </div>

      <aside className="lore-side">
        <div className="lore-panel">
          <div className="lore-panel-title">Linked from</div>
          <Backlinks campaignId={note.campaignId} kind="note" id={note.id} name={title} />
        </div>
        <div className="row between lore-side-foot">
          <span className="faint" style={{ fontSize: 12 }}>Autosaves as you type.</span>
          <button className="btn danger small" onClick={remove}>
            Delete note
          </button>
        </div>
      </aside>
    </div>
  )

  return (
    <>
      <div className="lore-bar">
        <button className="btn ghost small" onClick={onBack}>
          <Icon name="arrow-left" size={14} color="inherit" /> All notes
        </button>
        <button className="btn ghost small" aria-label="Previous note" disabled={!onPrev} onClick={onPrev}>
          <Icon name="chevron-left" size={15} color="inherit" />
        </button>
        <button className="btn ghost small" aria-label="Next note" disabled={!onNext} onClick={onNext}>
          <Icon name="chevron-right" size={15} color="inherit" />
        </button>
        {!isDemo() && (
          <div className="share-bar">
            <ShareControl campaignId={note.campaignId} kind="note" entity={note} />
          </div>
        )}
      </div>
      {/* The demo's record editors are read-only (see MasterDetail). */}
      {isDemo() ? (
        <fieldset className="demo-ro" disabled>
          {page}
        </fieldset>
      ) : (
        page
      )}
    </>
  )
}
