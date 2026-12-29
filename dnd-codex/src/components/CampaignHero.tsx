import { useEffect, useRef, useState } from 'react'
import type { CSSProperties, KeyboardEvent, RefObject } from 'react'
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
// T-165 / T-308: the banner stays clear. Cover, layout, rename and settings live in one
// "⋯" menu in the top-right corner.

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
  const menuTriggerRef = useRef<HTMLButtonElement>(null)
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
  // Enter or Escape in the name field puts focus back on the menu button.
  const refocusMenu = () => setTimeout(() => menuTriggerRef.current?.focus(), 0)

  const menuItems: MenuItem[] = [
    {
      icon: cover ? 'upload' : 'image',
      label: busy ? 'Adding cover…' : cover ? 'Upload new cover' : 'Add cover',
      disabled: busy,
      onPick: () => fileRef.current?.click(),
    },
  ]
  if (cover) menuItems.push({ icon: 'trash', label: 'Remove cover', danger: true, onPick: removeCover })
  if (onToggleEditLayout) {
    menuItems.push({ icon: 'layout', label: editingLayout ? 'Done editing layout' : 'Edit layout', onPick: onToggleEditLayout })
  }
  menuItems.push({ icon: 'pencil', label: 'Rename campaign', onPick: startRename })
  menuItems.push({ icon: 'settings', label: 'Campaign settings', onPick: onOpenSettings })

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
        <OptionsMenu items={menuItems} triggerRef={menuTriggerRef} />
      </div>
      <div className="ov-hero-body">
        <div className="ov-hero-title">
          {renaming ? (
            <input
              className="input ov-hero-input"
              aria-label="Campaign name"
              autoFocus
              value={nameDraft}
              onChange={(e) => setNameDraft(e.target.value)}
              onBlur={commitRename}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  commitRename()
                  refocusMenu()
                } else if (e.key === 'Escape') {
                  setRenaming(false)
                  refocusMenu()
                }
              }}
            />
          ) : (
            <h1 className="mb-0">{campaign.name}</h1>
          )}
        </div>
        {campaign.summary && <p className="ov-hero-summary">{campaign.summary}</p>}
      </div>
    </div>
  )
}

type IconName = Parameters<typeof Icon>[0]['name']

interface MenuItem {
  icon: IconName
  label: string
  danger?: boolean
  disabled?: boolean
  onPick: () => void
}

/**
 * The "⋯" menu button. Enter, Space or a click opens it and focuses the first item; the
 * arrow keys, Home and End move between items; Escape closes it and returns focus to the
 * button; Tab or a press outside closes it.
 */
function OptionsMenu({ items: entries, triggerRef }: { items: MenuItem[]; triggerRef: RefObject<HTMLButtonElement> }) {
  const [open, setOpen] = useState(false)
  const wrapRef = useRef<HTMLDivElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)

  const items = () => Array.from(menuRef.current?.querySelectorAll<HTMLElement>('[role="menuitem"]:not(:disabled)') ?? [])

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

  return (
    <div className="ov-hero-menu" ref={wrapRef}>
      <button
        ref={triggerRef}
        type="button"
        className={`btn small ov-hero-btn${open ? ' on' : ''}`}
        data-edit-focus="hero:edit-layout"
        aria-label="Campaign options"
        title="Campaign options: cover, layout, rename, settings"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? 'ov-hero-options' : undefined}
        onClick={() => setOpen((o) => !o)}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown' && !open) {
            e.preventDefault()
            setOpen(true)
          }
        }}
      >
        <span aria-hidden="true">⋯</span>
      </button>
      {open && (
        <div
          id="ov-hero-options"
          className="ov-hero-menu-panel"
          role="menu"
          aria-label="Campaign options"
          ref={menuRef}
          onKeyDown={onMenuKey}
        >
          {entries.map((m) => (
            <button
              key={m.icon + m.label}
              type="button"
              role="menuitem"
              tabIndex={-1}
              className={m.danger ? 'danger' : undefined}
              disabled={m.disabled}
              onClick={() => pick(m.onPick)}
            >
              <Icon name={m.icon} size={14} /> {m.label}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
