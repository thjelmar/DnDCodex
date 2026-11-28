import { useEffect, useRef, useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db/db'
import { createPlayerNote, updatePlayerNote, deletePlayerNote } from '../db/repo'
import { PlayerNav } from '../components/PlayerNav'
import { MasterDetail } from '../components/MasterDetail'
import { EntityImage } from '../components/EntityImage'
import { TokenIconPicker } from '../components/TokenIcon'
import { TagInput } from '../components/TagInput'
import { RichTextEditor } from '../components/RichTextEditor'
import { NotesSaveStatus } from '../components/NotesSaveStatus'
import { useConfirm } from '../components/ConfirmDialog'
import { Icon } from '../components/Icon'
import {
  CharacterSheetEditor,
  CharacterSheetView,
  DdbImport,
  emptyCharacterSheet,
  totalLevel,
} from '../components/CharacterSheet'
import { activeCharacter, characterTokenArt, setActiveCharacter, sortCharacters } from '../lib/characters'
import { GENERIC_TOKEN_ICON, npcTokenIcon } from '../lib/tokenIcons'
import type { CharacterSheet, PlayerNote } from '../db/types'

type SaveState = 'saved' | 'saving'

const isBlankHtml = (html: string) => html.replace(/<[^>]*>/g, '').replace(/&nbsp;/g, ' ').trim() === '' && !/<img\b/i.test(html)

const summary = (n: PlayerNote) => {
  const s = n.characterData
  if (!s) return 'No sheet yet'
  const cls = s.classes.map((c) => `${c.name} ${c.level}`).join(' / ')
  return [s.species, cls].filter(Boolean).join(' ') + ` · L${totalLevel(s)}`
}

/** Round portrait for a list row; a user icon stands in until one is uploaded. */
function Avatar({ imageId, size = 36 }: { imageId?: string | null; size?: number }) {
  const img = useLiveQuery(() => (imageId ? db.images.get(imageId) : undefined), [imageId])
  return (
    <span className="char-avatar" style={{ width: size, height: size }}>
      {img ? <img src={img.dataUrl} alt="" /> : <Icon name="user" size={Math.round(size / 2)} color="inherit" />}
    </span>
  )
}

// The player's "Characters" tab. It works like the DM's NPC page: a list with a New
// button and an editor with portrait, token icon, tags, backstory and the sheet.
export function PlayerCharactersPage() {
  const { campaignId } = useParams()
  const campaign = useLiveQuery(
    async () => (campaignId ? ((await db.campaigns.get(campaignId)) ?? null) : null),
    [campaignId],
  )
  const notes = useLiveQuery(
    () =>
      campaignId
        ? db.playerNotes.where('campaignId').equals(campaignId).filter((n) => n.section === 'character').toArray()
        : Promise.resolve<PlayerNote[]>([]),
    [campaignId],
  )
  const [searchParams] = useSearchParams()
  const [selectedId, setSelectedId] = useState<string | null>(() => searchParams.get('sel'))
  useEffect(() => {
    const s = searchParams.get('sel')
    if (s) setSelectedId(s)
  }, [searchParams])

  if (campaign === undefined || notes === undefined) return <div className="content faint">Loading…</div>
  if (!campaign || !campaignId) {
    return (
      <div className="content">
        <div className="empty">
          <p>That campaign doesn't exist.</p>
          <Link className="btn" to="/">Back to campaigns</Link>
        </div>
      </div>
    )
  }

  const sorted = sortCharacters(notes)
  const active = activeCharacter(notes)
  const selected = sorted.find((n) => n.id === selectedId) ?? null

  async function add() {
    const n = await createPlayerNote(campaignId!, { section: 'character' }, { draft: true })
    setSelectedId(n.id)
  }

  return (
    <div className="content player-page">
      <PlayerNav campaignId={campaign.id} />
      <h1 style={{ marginTop: 4 }}>Characters</h1>
      <p className="subtitle" style={{ marginBottom: 16 }}>
        Your characters in {campaign.name}. The starred one is the character your live sessions use.
      </p>
      <MasterDetail
        selected={!!selected}
        editableInDemo
        onBack={() => setSelectedId(null)}
        backLabel="All characters"
        list={
          <>
            <button className="btn small" data-testid="char-new" onClick={add}>
              <Icon name="plus" size={13} /> New character
            </button>
            {sorted.length === 0 && (
              <div className="char-empty" data-testid="char-list-empty" style={{ marginTop: 10 }}>
                <p className="faint" style={{ marginTop: 0 }}>
                  No characters yet. Create one, then build the sheet by hand or import it from D&amp;D Beyond.
                </p>
              </div>
            )}
            {sorted.map((n) => (
              <div
                key={n.id}
                className="list-row char-row"
                data-testid="char-row"
                style={{ cursor: 'pointer', borderColor: n.id === selectedId ? 'var(--accent)' : undefined }}
                onClick={() => setSelectedId(n.id)}
              >
                <Avatar imageId={n.imageId} />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div className="title">{n.title || 'Untitled'}</div>
                  <div className="sub">{summary(n)}</div>
                </div>
                <button
                  type="button"
                  className={`char-star${n.id === active?.id ? ' on' : ''}`}
                  aria-pressed={n.id === active?.id}
                  aria-label={n.id === active?.id ? 'Active character' : `Make ${n.title || 'this character'} the active character`}
                  title={n.id === active?.id ? 'Active character' : 'Make active'}
                  onClick={(e) => {
                    e.stopPropagation()
                    void setActiveCharacter(campaign.id, n.id)
                  }}
                >
                  ★
                </button>
              </div>
            ))}
          </>
        }
        detail={
          selected ? (
            <CharacterEditor
              key={selected.id}
              note={selected}
              isActive={selected.id === active?.id}
              onDeleted={() => setSelectedId(null)}
            />
          ) : (
            <div className="empty">
              <div className="big">🧝</div>
              <p>Select a character or create one.</p>
            </div>
          )
        }
      />
    </div>
  )
}

function CharacterEditor({ note, isActive, onDeleted }: { note: PlayerNote; isActive: boolean; onDeleted: () => void }) {
  const confirm = useConfirm()
  const [title, setTitle] = useState(note.title)
  const [imageId, setImageId] = useState<string | null>(note.imageId ?? null)
  const [tokenIcon, setTokenIcon] = useState<string | null>(note.tokenIcon ?? null)
  const [tags, setTags] = useState(note.tags)
  const [body, setBody] = useState(note.body)
  const [sheet, setSheet] = useState<CharacterSheet | null>(note.characterData ?? null)
  const [edit, setEdit] = useState(false)
  const [saveState, setSaveState] = useState<SaveState>('saved')
  const [first, setFirst] = useState(true)

  // Edits not yet written (the 500 ms debounce) are flushed when the editor unmounts,
  // for example when a phone player taps back right after choosing a portrait.
  const latest = useRef({ title, imageId, tokenIcon, tags, body, characterData: sheet })
  latest.current = { title, imageId, tokenIcon, tags, body, characterData: sheet }
  const dirty = useRef(false)
  useEffect(
    () => () => {
      if (dirty.current) void updatePlayerNote(note.id, latest.current)
    },
    [note.id],
  )

  useEffect(() => {
    if (first) setFirst(false)
    else {
      setSaveState('saving')
      dirty.current = true
    }
    const t = setTimeout(() => {
      dirty.current = false
      void updatePlayerNote(note.id, latest.current).then(() => setSaveState('saved'))
    }, 500)
    return () => clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [title, imageId, tokenIcon, tags, body, sheet, note.id])

  const art = characterTokenArt({ imageId, tokenIcon })
  const classText = sheet ? sheet.classes.map((c) => c.name).join(' ') : ''

  function adopt(next: CharacterSheet, name?: string, backstory?: string) {
    // A D&D Beyond import never replaces a portrait the player chose.
    setSheet(next)
    if (name && (!title.trim() || title === 'Untitled')) setTitle(name)
    if (backstory && isBlankHtml(body)) setBody(backstory)
  }

  return (
    <div data-testid="char-editor">
      <div className="row between" style={{ alignItems: 'center', marginBottom: 10 }}>
        {isActive ? (
          <span className="pill-tag" data-testid="char-active-badge">★ Active session character</span>
        ) : (
          <button className="btn ghost small" onClick={() => void setActiveCharacter(note.campaignId, note.id)}>
            ★ Make active
          </button>
        )}
        <NotesSaveStatus state={saveState} />
      </div>
      <div className="row char-head" style={{ gap: 16, alignItems: 'flex-start' }}>
        <div>
          <EntityImage campaignId={note.campaignId} imageId={imageId} onChange={setImageId} label="portrait" />
          <p className="faint" style={{ fontSize: 12, maxWidth: 132, margin: '6px 0 0' }}>
            The crop also becomes your map token.
          </p>
        </div>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div className="field">
            <label>Name</label>
            <input className="input" aria-label="Character name" value={title} onChange={(e) => setTitle(e.target.value)} />
          </div>
          <TokenIconPicker
            value={tokenIcon}
            autoId={npcTokenIcon({ name: title, role: classText, race: sheet?.species ?? '' }) ?? GENERIC_TOKEN_ICON}
            portraitImageId={art.imageId}
            onChange={setTokenIcon}
          />
        </div>
      </div>
      <div className="field">
        <label>Tags</label>
        <TagInput campaignId={note.campaignId} tags={tags} onChange={setTags} />
      </div>

      <div className="field">
        {sheet ? (
          <>
            <div className="row between" style={{ alignItems: 'center', marginBottom: 8 }}>
              <span className="char-sub-label" style={{ margin: 0 }}>Character sheet</span>
              <button className="btn ghost small" onClick={() => setEdit((e) => !e)}>
                <Icon name={edit ? 'eye' : 'pencil'} size={13} /> {edit ? 'View' : 'Edit'}
              </button>
            </div>
            {edit ? (
              <>
                <DdbImport existing={sheet.ddb} onImported={(s, name, backstory) => adopt({ ...s, ac: s.ac ?? sheet.ac }, name, backstory)} />
                <CharacterSheetEditor value={sheet} onChange={setSheet} />
              </>
            ) : (
              <CharacterSheetView value={sheet} name={title} />
            )}
          </>
        ) : (
          <div className="char-empty">
            <p className="faint" style={{ marginTop: 0 }}>Make this a structured character sheet: build it by hand, or import from D&amp;D Beyond.</p>
            <button className="btn small" onClick={() => setSheet(emptyCharacterSheet())}>
              <Icon name="plus" size={13} /> Create sheet
            </button>
            <div style={{ marginTop: 12 }}><DdbImport onImported={adopt} /></div>
          </div>
        )}
      </div>

      <RichTextEditor
        campaignId={note.campaignId}
        value={body}
        onChange={setBody}
        label="Backstory & notes"
        placeholder="Write freely. Formatting, [[wiki links]], and images all work."
        minHeight={200}
        variant="player"
      />

      <div className="row between" style={{ marginTop: 14 }}>
        <span className="faint" style={{ fontSize: 12 }}>Autosaves as you type.</span>
        <button
          className="btn danger small"
          onClick={async () => {
            if (
              await confirm({
                title: 'Delete character?',
                message: (<>Delete <strong>{note.title}</strong>? This can't be undone.</>),
                confirmLabel: 'Delete',
                danger: true,
              })
            ) {
              await deletePlayerNote(note.id)
              onDeleted()
            }
          }}
        >
          Delete character
        </button>
      </div>
    </div>
  )
}
