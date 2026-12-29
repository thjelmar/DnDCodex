import { useEffect, useRef, useState, type ReactNode } from 'react'
import { EntityImage } from './EntityImage'
import { ImageCropDialog } from './ImageCropDialog'
import { TokenIconPicker } from './TokenIcon'
import { TagInput } from './TagInput'
import { RichTextEditor } from './RichTextEditor'
import { CharacterSheetEditor, CharacterSheetView, DdbImport, emptyCharacterSheet } from './CharacterSheet'
import { NotesSaveStatus, type SaveState } from './NotesSaveStatus'
import { Icon } from './Icon'
import { GENERIC_TOKEN_ICON } from '../lib/tokenIcons'
import { characterAutoIcon, characterSubtitle } from '../lib/characters'
import type { CharacterSheet } from '../db/types'

/** The campaign id library characters use for the editors that need one (tags, rich text). Never synced. */
export const LIBRARY_SCOPE = 'character-library'

/** Everything the editor changes. A campaign character keeps its portrait as `imageId`; a
 *  library character keeps it inline as `portrait`. */
export interface CharacterFields {
  title: string
  body: string
  tags: string[]
  imageId: string | null
  portrait: string | null
  tokenIcon: string | null
  characterData: CharacterSheet | null
}

function isBlankHtml(html: string): boolean {
  return !html.replace(/<[^>]*>/g, '').replace(/&nbsp;/g, ' ').trim()
}

/** Portrait control for a library character: the same file picker and crop dialog as
 *  EntityImage, but the result stays inline as a data URL. */
function LibraryPortrait({ value, onChange }: { value: string | null; onChange: (v: string | null) => void }) {
  const fileRef = useRef<HTMLInputElement>(null)
  const [pending, setPending] = useState<File | null>(null)
  return (
    <div className="entity-image" style={{ width: 132 }}>
      <input
        ref={fileRef}
        type="file"
        accept="image/*"
        style={{ display: 'none' }}
        onChange={(e) => {
          const f = e.target.files?.[0]
          if (fileRef.current) fileRef.current.value = ''
          if (f && f.type.startsWith('image/')) setPending(f)
        }}
      />
      {value ? (
        <>
          <img src={value} alt="portrait" style={{ width: 132, height: 156, objectFit: 'cover' }} className="entity-image-img" />
          <div className="row" style={{ gap: 6, marginTop: 6 }}>
            <button className="btn ghost small" onClick={() => fileRef.current?.click()}>Change</button>
            <button className="btn ghost small danger" onClick={() => onChange(null)}>Remove</button>
          </div>
        </>
      ) : (
        <button className="entity-image-empty" style={{ width: 132, height: 156 }} onClick={() => fileRef.current?.click()} title="Add a portrait">
          <Icon name="image" size={26} strokeWidth={1.5} />
          <span style={{ fontSize: 12 }}>Add portrait</span>
        </button>
      )}
      {pending && (
        <ImageCropDialog
          file={pending}
          aspect={132 / 156}
          tokenPreview
          title="Adjust portrait"
          onCancel={() => setPending(null)}
          onSave={(processed) => {
            setPending(null)
            onChange(processed.dataUrl)
          }}
        />
      )}
    </div>
  )
}

/**
 * The character editor (T-138), shared by a campaign character and a library character:
 * portrait, name, token icon, tags, description and the character sheet.
 */
export function CharacterEditor({
  initial,
  scopeId,
  library,
  onSave,
  header,
  footer,
}: {
  initial: CharacterFields
  /** The campaign the character is in, or LIBRARY_SCOPE for a library character. */
  scopeId: string
  library: boolean
  onSave: (f: CharacterFields) => Promise<void> | void
  /** Shown above the form (the active badge, the assign control). */
  header?: ReactNode
  /** Extra buttons next to Delete. */
  footer?: ReactNode
}) {
  const [f, setF] = useState<CharacterFields>(initial)
  const set = (patch: Partial<CharacterFields>) => setF((cur) => ({ ...cur, ...patch }))
  const [sheetEdit, setSheetEdit] = useState(false)
  const [saveState, setSaveState] = useState<SaveState>('saved')
  const first = useRef(true)

  useEffect(() => {
    if (first.current) first.current = false
    else setSaveState('saving')
    const t = setTimeout(() => {
      void Promise.resolve(onSave(f)).then(() => setSaveState('saved'))
    }, 500)
    return () => clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [f])

  const subtitle = characterSubtitle({ characterData: f.characterData })
  const takeName = (name?: string) => {
    if (name && (!f.title.trim() || f.title === 'New character' || f.title === 'Untitled')) return { title: name }
    return {}
  }
  return (
    <div data-testid="char-editor">
      <div className="share-bar" style={{ gap: 8 }}>
        {header}
        <span style={{ flex: 1 }} />
        <NotesSaveStatus state={saveState} />
      </div>

      <div className="row entity-head" style={{ gap: 16, alignItems: 'flex-start' }}>
        {library ? (
          <LibraryPortrait value={f.portrait} onChange={(portrait) => set({ portrait })} />
        ) : (
          <EntityImage campaignId={scopeId} imageId={f.imageId} onChange={(imageId) => set({ imageId })} label="portrait" />
        )}
        <div style={{ flex: 1, minWidth: 0 }}>
          <div className="field">
            <label>Name</label>
            <input className="input" aria-label="Character name" value={f.title} onChange={(e) => set({ title: e.target.value })} />
            {subtitle && <div className="faint" style={{ fontSize: 12, marginTop: 4 }}>{subtitle} · set in the sheet below</div>}
          </div>
          <TokenIconPicker
            value={f.tokenIcon}
            autoId={characterAutoIcon({ title: f.title, tokenIcon: null, characterData: f.characterData }) ?? GENERIC_TOKEN_ICON}
            portraitImageId={library ? null : f.imageId}
            portraitUrl={library ? f.portrait : null}
            onChange={(tokenIcon) => set({ tokenIcon })}
          />
          <p className="faint" style={{ fontSize: 12, margin: '2px 0 0' }}>
            The portrait crops to a token too. Pick an icon to use that instead.
          </p>
        </div>
      </div>

      <div className="field">
        <label>Tags</label>
        <TagInput campaignId={scopeId} tags={f.tags} onChange={(tags) => set({ tags })} />
      </div>

      <RichTextEditor
        campaignId={scopeId}
        value={f.body}
        onChange={(body) => set({ body })}
        label="Description and backstory"
        placeholder="Appearance, personality, goals, [[wiki links]]…"
        minHeight={180}
        variant="player"
      />

      <div className="field">
        {f.characterData ? (
          <>
            <div className="row between" style={{ alignItems: 'center', marginBottom: 8 }}>
              <span className="char-sub-label" style={{ margin: 0 }}>Character sheet</span>
              <button className="btn ghost small" onClick={() => setSheetEdit((e) => !e)}>
                <Icon name={sheetEdit ? 'eye' : 'pencil'} size={13} /> {sheetEdit ? 'View' : 'Edit'}
              </button>
            </div>
            {sheetEdit ? (
              <>
                <DdbImport
                  existing={f.characterData.ddb}
                  onImported={(sheet, name, backstory) =>
                    set({
                      characterData: { ...sheet, ac: sheet.ac ?? f.characterData?.ac },
                      ...takeName(name),
                      ...(backstory && isBlankHtml(f.body) ? { body: backstory } : {}),
                    })
                  }
                />
                <CharacterSheetEditor value={f.characterData} onChange={(characterData) => set({ characterData })} />
              </>
            ) : (
              <CharacterSheetView value={f.characterData} name={f.title} />
            )}
          </>
        ) : (
          <div className="char-empty">
            <p className="faint" style={{ marginTop: 0 }}>
              Make this a structured character sheet. Build it by hand, or import from D&amp;D Beyond.
            </p>
            <button className="btn small" onClick={() => { set({ characterData: emptyCharacterSheet() }); setSheetEdit(true) }}>
              <Icon name="plus" size={13} /> Create sheet
            </button>
            <div style={{ marginTop: 12 }}>
              <DdbImport
                onImported={(sheet, name, backstory) =>
                  set({ characterData: sheet, ...takeName(name), ...(backstory && isBlankHtml(f.body) ? { body: backstory } : {}) })
                }
              />
            </div>
          </div>
        )}
      </div>

      <div className="row between">
        <span className="faint" style={{ fontSize: 12 }}>Autosaves as you type.</span>
        <span className="row" style={{ gap: 8 }}>{footer}</span>
      </div>
    </div>
  )
}
