import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'

/**
 * A small popover: a trigger button and a floating panel. Closes on an outside
 * press, on Escape, and when the content calls `close`. Used for the map
 * switcher, the overflow menu and the rail flyouts.
 */
export function BmMenu({
  trigger,
  label,
  className = '',
  panelClassName = '',
  buttonClassName = 'bm-btn',
  children,
  open: controlled,
  onOpenChange,
}: {
  trigger: ReactNode
  label: string
  className?: string
  panelClassName?: string
  buttonClassName?: string
  children: (close: () => void) => ReactNode
  open?: boolean
  onOpenChange?: (open: boolean) => void
}) {
  const [inner, setInner] = useState(false)
  const open = controlled ?? inner
  const setOpen = (o: boolean) => {
    setInner(o)
    onOpenChange?.(o)
  }
  const ref = useRef<HTMLDivElement>(null)
  const panel = useRef<HTMLDivElement>(null)
  // T-286: on a phone a menu stays on screen. It moves in from the edges and scrolls if it is too tall.
  useLayoutEffect(() => {
    const el = panel.current
    if (!open || !el || !window.matchMedia('(max-width: 820px), (pointer: coarse) and (max-height: 500px)').matches) return
    const edge = 8
    const vw = window.visualViewport?.width ?? window.innerWidth
    const vh = window.visualViewport?.height ?? window.innerHeight
    const r = el.getBoundingClientRect()
    const width = Math.min(r.width, vw - edge * 2)
    // A side menu may slide up to use the whole height; a drop-down stays under its button.
    const height = Math.min(el.scrollHeight + 2, vh - edge * 2)
    const top = panelClassName.includes('bm-menu-side') ? Math.max(edge, Math.min(r.top, vh - edge - height)) : r.top
    Object.assign(el.style, {
      position: 'fixed',
      top: `${top}px`,
      left: `${Math.max(edge, Math.min(r.left, vw - edge - width))}px`,
      right: 'auto',
      maxWidth: `${vw - edge * 2}px`,
      maxHeight: `${vh - edge - top}px`,
    })
  }, [open, panelClassName])
  useEffect(() => {
    if (!open) return
    const onDown = (e: PointerEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        setInner(false)
        onOpenChange?.(false)
      }
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setInner(false)
        onOpenChange?.(false)
      }
    }
    document.addEventListener('pointerdown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('pointerdown', onDown)
      document.removeEventListener('keydown', onKey)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])
  return (
    <div className={`bm-menu ${className}`} ref={ref}>
      <button
        type="button"
        className={`${buttonClassName}${open ? ' on' : ''}`}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={label}
        title={label}
        onClick={() => setOpen(!open)}
      >
        {trigger}
      </button>
      {open && (
        <div ref={panel} className={`bm-menu-panel ${panelClassName}`} role="menu">
          {children(() => setOpen(false))}
        </div>
      )}
    </div>
  )
}
