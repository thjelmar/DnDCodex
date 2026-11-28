import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useEditor, EditorContent, type Editor } from '@tiptap/react'
import StarterKit from '@tiptap/starter-kit'
import Image from '@tiptap/extension-image'
import Placeholder from '@tiptap/extension-placeholder'
import { WikiLink } from '../editor/WikiLink'
import { Spoiler } from '../editor/Spoiler'
import { NoteCard } from '../editor/NoteCard'
import { Icon } from './Icon'
import { useRevealConfirm } from './ConfirmDialog'
import { useWikiResolver } from '../editor/useWikiResolver'
import { processImageFile } from '../lib/image'
import { isDemo } from '../lib/demo'
import type { Id } from '../db/types'

// A WYSIWYG rich-text editor storing HTML. Supports headings, bold/italic,
// lists, blockquotes, [[wiki links]], and inline images (downscaled, embedded
// as data URLs). Used for every prose field in the app.
export function RichTextEditor({
  campaignId,
  value,
  onChange,
  label,
  placeholder,
  editable: editableProp = true,
  minHeight,
  revealNeedsConfirm = false,
  shareable = false,
  onWikiLink,
  demoEditable = false,
  onEditor,
  variant,
}: {
  campaignId: Id
  value: string
  onChange?: (html: string) => void
  label?: ReactNode
  placeholder?: string
  editable?: boolean
  minHeight?: number
  /** When true (the entity is already shared), unmarking a spoiler asks first. */
  revealNeedsConfirm?: boolean
  /** When true, this field can be shared with players — show the spoiler legend
   *  so hidden (locked) regions are visible at a glance. */
  shareable?: boolean
  /** Overrides wiki-link clicks (e.g. the Run screen peeks instead of navigating). */
  onWikiLink?: (target: string) => void
  /** The demo renders prose read-only. A field backed by the demo's throwaway local
   *  database (session notes) opts in so the demo can show real editing. */
  demoEditable?: boolean
  /** Hands the live tiptap editor to the parent (for quick-insert buttons). */
  onEditor?: (editor: Editor | null) => void
  /** 'player' swaps the toolbar for a labeled one with no spoiler lock (a DM-only tool). */
  variant?: 'player'
}) {
  const { follow } = useWikiResolver(campaignId)
  const fileRef = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)
  // The demo is read-only: every prose field renders as its non-editable view,
  // except fields that opt in with `demoEditable` (they only write the local demo database).
  const editable = editableProp && (!isDemo() || demoEditable)

  const editor = useEditor({
    editable,
    extensions: [
      StarterKit,
      Image.configure({ allowBase64: true }),
      WikiLink,
      Spoiler,
      NoteCard,
      Placeholder.configure({ placeholder: placeholder ?? 'Write here…' }),
    ],
    content: value || '',
    onUpdate: ({ editor }) => onChange?.(editor.getHTML()),
    editorProps: {
      // Keep the caret clear of the panel edges (and of a phone's on-screen keyboard).
      scrollMargin: { top: 56, bottom: 120, left: 0, right: 0 },
      scrollThreshold: { top: 56, bottom: 120, left: 0, right: 0 },
      // On a touch screen iOS already scrolls the caret into view above the keyboard. Doing it a
      // second time here on every keystroke makes the screen stutter, so leave it to the browser.
      handleScrollToSelection: () => typeof window !== 'undefined' && window.matchMedia('(pointer: coarse)').matches,
      attributes: {
        class: 'rte-content',
        ...(minHeight ? { style: `min-height:${minHeight}px` } : {}),
      },
    },
  })

  useEffect(() => {
    onEditor?.(editor ?? null)
    return () => onEditor?.(null)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editor])

  // Sync the editor when its source value changes externally — always for
  // read-only editors, and for editable ones only while unfocused, so a
  // programmatic fill (e.g. importing a backstory) shows up without ever
  // disrupting the user's active typing.
  useEffect(() => {
    // useEditor creates the editor while React renders and schedules its destruction 1 ms
    // later, cancelling that when the component's effects run. If the effects run later
    // than that (it happens in Safari), `editor` here is one tiptap has already destroyed,
    // and getHTML() throws because a destroyed editor has no schema (T-71). useEditor then
    // swaps in a new editor, which re-runs this effect, so skipping is safe.
    if (!editor || editor.isDestroyed || value === editor.getHTML()) return
    if (editable && editor.isFocused) return
    editor.commands.setContent(value || '', { emitUpdate: false })
  }, [value, editable, editor])

  async function handleFiles(files: FileList | null) {
    const file = files?.[0]
    if (!file || !editor) return
    setBusy(true)
    try {
      const processed = await processImageFile(file)
      editor.chain().focus().setImage({ src: processed.dataUrl, alt: file.name }).run()
    } catch {
      /* ignore bad image */
    } finally {
      setBusy(false)
      if (fileRef.current) fileRef.current.value = ''
    }
  }

  // Follow wiki links on click (both editable and read-only).
  function onClick(e: React.MouseEvent) {
    const anchor = (e.target as HTMLElement).closest('a[data-wikilink]')
    if (anchor) {
      e.preventDefault()
      const target = anchor.getAttribute('data-wikilink') || anchor.textContent || ''
      if (onWikiLink) onWikiLink(target)
      else follow(target)
    }
  }

  if (!editable) {
    return (
      <div className="rte" onClick={onClick}>
        <EditorContent editor={editor} />
      </div>
    )
  }

  const spoilerCount = shareable ? (value.match(/data-spoiler/g) || []).length : 0

  return (
    <div className="field">
      {label && <label>{label}</label>}
      <div className="rte rte-editable">
        <Toolbar editor={editor} onInsertImage={() => fileRef.current?.click()} busy={busy} revealNeedsConfirm={revealNeedsConfirm} variant={variant} />
        <div onClick={onClick}>
          <EditorContent editor={editor} />
        </div>
      </div>
      {shareable && spoilerCount > 0 && (
        <div
          className="rte-spoiler-legend"
          title="These regions are hidden from players when you share. To reveal one, select it and click the lock again, then re-share."
        >
          <Icon name="lock" size={12} color="currentColor" />
          {spoilerCount} hidden from players
        </div>
      )}
      <input
        ref={fileRef}
        type="file"
        accept="image/*"
        style={{ display: 'none' }}
        onChange={(e) => handleFiles(e.target.files)}
      />
    </div>
  )
}

function Btn({
  active,
  onClick,
  title,
  label,
  children,
}: {
  active?: boolean
  onClick: () => void
  title: string
  /** Shown beside the icon in the player toolbar (hidden on phones). */
  label?: string
  children: React.ReactNode
}) {
  return (
    <button
      type="button"
      className={`rte-btn${active ? ' active' : ''}`}
      title={title}
      onMouseDown={(e) => e.preventDefault()}
      onClick={onClick}
      aria-label={label}
    >
      {children}
      {label && <span className="rte-btn-label">{label}</span>}
    </button>
  )
}

function Toolbar({
  editor,
  onInsertImage,
  busy,
  revealNeedsConfirm,
  variant,
}: {
  editor: Editor | null
  onInsertImage: () => void
  busy: boolean
  revealNeedsConfirm: boolean
  variant?: 'player'
}) {
  const revealConfirm = useRevealConfirm()
  // Re-render the toolbar on selection/content changes so active states update.
  const [, setTick] = useState(0)
  useEffect(() => {
    if (!editor) return
    const update = () => setTick((t) => t + 1)
    editor.on('transaction', update)
    return () => {
      editor.off('transaction', update)
    }
  }, [editor])

  if (!editor) return null

  function toggleWikiLink() {
    if (!editor) return
    const { from, to } = editor.state.selection
    const text = editor.state.doc.textBetween(from, to)
    if (editor.isActive('wikiLink')) {
      editor.chain().focus().unsetMark('wikiLink').run()
    } else if (text) {
      editor.chain().focus().setMark('wikiLink', { target: text }).run()
    }
  }

  async function toggleSpoiler() {
    if (!editor) return
    const ok = await revealConfirm(editor.isActive('spoiler'), revealNeedsConfirm)
    if (!ok) return
    editor.chain().focus().toggleMark('spoiler').run()
  }

  if (variant === 'player') {
    return (
      <div className="rte-toolbar rte-toolbar-player" role="toolbar" aria-label="Formatting">
        <Btn title="Bold (Ctrl+B)" label="Bold" active={editor.isActive('bold')} onClick={() => editor.chain().focus().toggleBold().run()}>
          <strong>B</strong>
        </Btn>
        <Btn title="Italic (Ctrl+I)" label="Italic" active={editor.isActive('italic')} onClick={() => editor.chain().focus().toggleItalic().run()}>
          <em>I</em>
        </Btn>
        <span className="rte-sep" />
        <Btn title="Heading" label="Heading" active={editor.isActive('heading', { level: 2 })} onClick={() => editor.chain().focus().toggleHeading({ level: 2 }).run()}>
          H
        </Btn>
        <Btn title="Bullet list" label="List" active={editor.isActive('bulletList')} onClick={() => editor.chain().focus().toggleBulletList().run()}>
          •
        </Btn>
        <Btn title="Quote" label="Quote" active={editor.isActive('blockquote')} onClick={() => editor.chain().focus().toggleBlockquote().run()}>
          <Icon name="quote" size={14} color="currentColor" />
        </Btn>
        <span className="rte-sep" />
        <Btn title="Link an NPC or place (select its name first)" label="Link" active={editor.isActive('wikiLink')} onClick={toggleWikiLink}>
          [[ ]]
        </Btn>
        <Btn title="Insert image" label="Image" onClick={onInsertImage}>
          {busy ? '…' : <Icon name="image" size={15} />}
        </Btn>
      </div>
    )
  }

  return (
    <div className="rte-toolbar">
      <Btn title="Bold (Ctrl+B)" active={editor.isActive('bold')} onClick={() => editor.chain().focus().toggleBold().run()}>
        <strong>B</strong>
      </Btn>
      <Btn title="Italic (Ctrl+I)" active={editor.isActive('italic')} onClick={() => editor.chain().focus().toggleItalic().run()}>
        <em>I</em>
      </Btn>
      <span className="rte-sep" />
      <Btn title="Heading" active={editor.isActive('heading', { level: 2 })} onClick={() => editor.chain().focus().toggleHeading({ level: 2 }).run()}>
        H
      </Btn>
      <Btn title="Subheading" active={editor.isActive('heading', { level: 3 })} onClick={() => editor.chain().focus().toggleHeading({ level: 3 }).run()}>
        h
      </Btn>
      <span className="rte-sep" />
      <Btn title="Bullet list" active={editor.isActive('bulletList')} onClick={() => editor.chain().focus().toggleBulletList().run()}>
        •
      </Btn>
      <Btn title="Numbered list" active={editor.isActive('orderedList')} onClick={() => editor.chain().focus().toggleOrderedList().run()}>
        1.
      </Btn>
      <Btn title="Quote" active={editor.isActive('blockquote')} onClick={() => editor.chain().focus().toggleBlockquote().run()}>
        <Icon name="quote" size={14} color="currentColor" />
      </Btn>
      <span className="rte-sep" />
      <Btn title="Wiki link (select text first)" active={editor.isActive('wikiLink')} onClick={toggleWikiLink}>
        [[ ]]
      </Btn>
      <Btn
        title="Spoiler — hidden from players until you reveal it (select text first)"
        active={editor.isActive('spoiler')}
        onClick={toggleSpoiler}
      >
        <Icon name="lock" size={15} />
      </Btn>
      <Btn title="Insert image" onClick={onInsertImage}>
        {busy ? '…' : <Icon name="image" size={15} />}
      </Btn>
    </div>
  )
}
