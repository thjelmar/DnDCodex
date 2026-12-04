import { useEffect, useRef, useState } from 'react'
import type { ButtonHTMLAttributes, CSSProperties, KeyboardEvent } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db/db'
import { createImage, deleteImage, updateCampaign } from '../db/repo'
import { processImageFile } from '../lib/image'
import { Icon } from './Icon'
import { useConfirm } from './ConfirmDialog'
import type { Campaign } from '../db/types'

// The Overview banner: campaign name (inline rename), one-line summary, and the
// optional cover image behind them. With no cover it falls back to a soft
// gradient from the campaign's own color, so the page never opens on an
// "add an image" prompt. The cover is a StoredImage via campaign.coverImageId.
//
// T-165: the actions are one compact row in the top-right corner so the cover stays
// visible. On a phone they're icon-only (accessible name via aria-label, tooltip via
// title); wider screens also show the text. "Change cover" opens a small menu with
// "Upload new cover" and "Remove cover" (behind a confirm).

export function CampaignHero({
  campaign,
  onOpenSettings,
  editingLayout,
  onToggleEditLayout,
}: {
  campaign: Campaign
  onOpenSettings: () => void
  /** True while the Overview is in edit mode (T-89). */
  editingLayout?: boolean
  onToggleEditLayout?: () => void
}) {
  const fileRef = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)
  const [renaming, setRenaming] = useState(false)
  const [nameDraft, setNameDraft] = useState('')
  const confirm = useConfirm()

  const cover = useLiveQuery(
    () => (campaign.coverImageId ? db.images.get(campaign.coverImageId) : undefined),
    [campaign.coverImageId],
  )

  const startRename = () => {
    setNameDraft(campaign.name)
    setRenaming(true)
  }
  const commitRename = async () => {
    const next = nameDraft.trim()
    setRenaming(false)
    if (next && next !== campaign.name) await updateCampaign(campaign.id, { name: next })
  }

  async function handleFiles(files: FileList | null) {
    const file = files?.[0]
    if (!file) return
    setBusy(true)
    try {
      const processed = await processImageFile(file)
      const image = await createImage(campaign.id, {
        name: file.name,
        mime: processed.mime,
        dataUrl: processed.dataUrl,
        width: processed.width,
        height: processed.height,
        bytes: processed.bytes,
      })
      // Replace any previous cover, cleaning up the old image.
      const previous = campaign.coverImageId
      await updateCampaign(campaign.id, { coverImageId: image.id })
      if (previous) await deleteImage(previous)
    } finally {
      setBusy(false)
      if (fileRef.current) fileRef.current.value = ''
    }
  }

  async function removeCover() {
    const ok = await confirm({
      title: 'Remove cover?',
      message: 'The cover image is deleted. You can add a new one at any time.',
      confirmLabel: 'Remove cover',
      danger: true,
    })
    if (!ok) return
    const previous = campaign.coverImageId
    await updateCampaign(campaign.id, { coverImageId: null })
    if (previous) await deleteImage(previous)
  }

  const style = {
    '--hero-color': campaign.color,
    backgroundImage: cover ? `url("${cover.dataUrl}")` : undefined,
  } as CSSProperties

  return (
    <div className={`ov-hero${cover ? ' has-cover' : ''}`} style={style}>
      <input
        ref={fileRef}
        type="file"
        accept="image/*"
        style={{ display: 'none' }}
        onChange={(e) => handleFiles(e.target.files)}
      />
      <div className="ov-hero-actions">
        {cover ? (
          <CoverMenu
            busy={busy}
            onUpload={() => fileRef.current?.click()}
            onRemove={removeCover}
          />
        ) : (
          <HeroButton
            icon="image"
            label={busy ? 'Adding cover…' : 'Add cover'}
            disabled={busy}
            onClick={() => fileRef.current?.click()}
          />
        )}
        {onToggleEditLayout && (
          <HeroButton
            icon="pencil"
            label="Edit layout"
            data-edit-focus="hero:edit-layout"
            aria-pressed={!!editingLayout}
            onClick={onToggleEditLayout}
          />
        )}
        <HeroButton icon="settings" label="Campaign settings" onClick={onOpenSettings} />
      </div>
      <div className="ov-hero-body">
        <div className="ov-hero-title">
          {renaming ? (
            <input
              className="input ov-hero-input"
              autoFocus
              value={nameDraft}
              onChange={(e) => setNameDraft(e.target.value)}
              onBlur={commitRename}
              onKeyDown={(e) => {
                if (e.key === 'Enter') commitRename()
                else if (e.key === 'Escape') setRenaming(false)
              }}
            />
          ) : (
            <>
              <h1 className="mb-0">{campaign.name}</h1>
              <button
                className="btn ghost small ov-hero-rename"
                title="Rename campaign"
                aria-label="Rename campaign"
                onClick={startRename}
              >
                <Icon name="pencil" size={14} />
              </button>
            </>
          )}
        </div>
        {campaign.summary && <p className="ov-hero-summary">{campaign.summary}</p>}
      </div>
    </div>
  )
}

type IconName = Parameters<typeof Icon>[0]['name']

/** A compact hero action: icon-only on a phone, icon + text on wider screens. */
function HeroButton({
  icon,
  label,
  ...rest
}: {
  icon: IconName
  label: string
} & ButtonHTMLAttributes<HTMLButtonElement> & { 'data-edit-focus'?: string }) {
  return (
    <button type="button" className="btn small ov-hero-btn" aria-label={label} title={label} {...rest}>
      <Icon name={icon} size={14} />
      <span className="ov-hero-btn-label" aria-hidden="true">
        {label}
      </span>
    </button>
  )
}

/**
 * The "Change cover" menu button. Enter, Space or a click opens it and focuses the
 * first item; the arrow keys, Home and End move between items; Escape closes it and
 * returns focus to the button; Tab or a press outside closes it.
 */
function CoverMenu({
  busy,
  onUpload,
  onRemove,
}: {
  busy: boolean
  onUpload: () => void
  onRemove: () => void
}) {
  const [open, setOpen] = useState(false)
  const wrapRef = useRef<HTMLDivElement>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)

  const items = () => Array.from(menuRef.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? [])

  useEffect(() => {
    if (!open) return
    items()[0]?.focus()
    const onDown = (e: PointerEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('pointerdown', onDown)
    return () => document.removeEventListener('pointerdown', onDown)
  }, [open])

  const close = (refocus: boolean) => {
    setOpen(false)
    if (refocus) triggerRef.current?.focus()
  }

  const onMenuKey = (e: KeyboardEvent) => {
    const list = items()
    const i = list.indexOf(document.activeElement as HTMLElement)
    if (e.key === 'Escape') {
      e.preventDefault()
      e.stopPropagation()
      close(true)
    } else if (e.key === 'ArrowDown') {
      e.preventDefault()
      list[(i + 1) % list.length]?.focus()
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      list[(i - 1 + list.length) % list.length]?.focus()
    } else if (e.key === 'Home') {
      e.preventDefault()
      list[0]?.focus()
    } else if (e.key === 'End') {
      e.preventDefault()
      list[list.length - 1]?.focus()
    } else if (e.key === 'Tab') {
      setOpen(false)
    }
  }

  const pick = (action: () => void) => {
    close(true)
    action()
  }

  const label = busy ? 'Changing cover…' : 'Change cover'
  return (
    <div className="ov-hero-menu" ref={wrapRef}>
      <button
        ref={triggerRef}
        type="button"
        className={`btn small ov-hero-btn${open ? ' on' : ''}`}
        aria-label={label}
        title={label}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? 'ov-hero-cover-menu' : undefined}
        disabled={busy}
        onClick={() => setOpen((o) => !o)}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown' && !open) {
            e.preventDefault()
            setOpen(true)
          }
        }}
      >
        <Icon name="image" size={14} />
        <span className="ov-hero-btn-label" aria-hidden="true">
          {label}
        </span>
      </button>
      {open && (
        <div
          id="ov-hero-cover-menu"
          className="ov-hero-menu-panel"
          role="menu"
          aria-label="Cover"
          ref={menuRef}
          onKeyDown={onMenuKey}
        >
          <button type="button" role="menuitem" tabIndex={-1} onClick={() => pick(onUpload)}>
            <Icon name="upload" size={14} /> Upload new cover
          </button>
          <button type="button" role="menuitem" tabIndex={-1} className="danger" onClick={() => pick(onRemove)}>
            <Icon name="trash" size={14} /> Remove cover
          </button>
        </div>
      )}
    </div>
  )
}
