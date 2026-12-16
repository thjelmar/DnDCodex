import { useCallback, useEffect, useRef, useState } from 'react'

type FsElement = HTMLElement & { webkitRequestFullscreen?: () => void }
type FsDocument = Document & { webkitFullscreenElement?: Element | null; webkitExitFullscreen?: () => void }

const fsElement = (doc: FsDocument) => doc.fullscreenElement ?? doc.webkitFullscreenElement ?? null
function leaveFullscreen() {
  const doc = document as FsDocument
  if (doc.exitFullscreen) doc.exitFullscreen().catch(() => {})
  else doc.webkitExitFullscreen?.()
}

/**
 * Full-screen mode for a page section: `expanded` drives an in-page overlay
 * (CSS), and entering also asks the browser for real full screen when allowed.
 * We fullscreen the whole document, not one element, so app dialogs (confirms,
 * side panels) still render on top. Esc exits: the browser handles it in real
 * full screen; in overlay-only mode we do, unless `escBusy()` says Esc belongs
 * to something else (e.g. an open side panel).
 */
export function useFullscreen(escBusy: () => boolean = () => false, startExpanded = false) {
  const [expanded, setExpanded] = useState(startExpanded)
  const usedApi = useRef(false)
  const busy = useRef(escBusy)
  busy.current = escBusy

  function enter() {
    setExpanded(true)
    // Real full screen where the browser offers it: desktop, Android Chrome, iPad Safari (the
    // webkit-prefixed form). iPhone Safari has neither, so there the in-page overlay is all we have.
    const el = document.documentElement as FsElement
    const doc = document as FsDocument
    if (fsElement(doc)) return
    try {
      const p = el.requestFullscreen ? el.requestFullscreen() : el.webkitRequestFullscreen?.()
      if (p) {
        Promise.resolve(p)
          .then(() => {
            usedApi.current = true
          })
          .catch(() => {
            /* not allowed here: the in-page overlay still works */
          })
      } else if (el.webkitRequestFullscreen) {
        // The old prefixed form returns nothing; fullscreenchange tells us when it took.
        setTimeout(() => {
          if (fsElement(doc)) usedApi.current = true
        }, 300)
      }
    } catch {
      /* ignore */
    }
  }

  function exit() {
    setExpanded(false)
    if (usedApi.current && fsElement(document as FsDocument)) leaveFullscreen()
    usedApi.current = false
  }

  useEffect(() => {
    if (!expanded) return
    // The browser's own Esc leaves real full screen; follow it out.
    const onFsChange = () => {
      if (!fsElement(document as FsDocument) && usedApi.current) {
        usedApi.current = false
        setExpanded(false)
      }
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !usedApi.current && !busy.current()) setExpanded(false)
    }
    document.addEventListener('fullscreenchange', onFsChange)
    document.addEventListener('webkitfullscreenchange', onFsChange)
    document.addEventListener('keydown', onKey)
    const prevOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.removeEventListener('fullscreenchange', onFsChange)
      document.removeEventListener('webkitfullscreenchange', onFsChange)
      document.removeEventListener('keydown', onKey)
      document.body.style.overflow = prevOverflow
    }
  }, [expanded])

  // Starting expanded while the browser is already in real full screen means an earlier
  // instance handed it over (see handOff), so this one takes over leaving it. Deferred a
  // tick so the development double-mount doesn't drop full screen straight away.
  useEffect(() => {
    if (!startExpanded) return
    const t = setTimeout(() => {
      if (fsElement(document as FsDocument)) usedApi.current = true
    }, 0)
    return () => clearTimeout(t)
  }, [])

  // Leaving the page while expanded must not strand the browser in full screen.
  useEffect(
    () => () => {
      if (usedApi.current && fsElement(document as FsDocument)) leaveFullscreen()
    },
    [],
  )

  /** Call just before this section is swapped for another that starts expanded: unmounting
   *  then leaves the browser in full screen. */
  function handOff() {
    usedApi.current = false
  }

  return { expanded, enter, exit, handOff }
}

/**
 * For a page that swaps one full screen section for another, such as the map editor when the
 * DM picks another map. Each section has its own useFullscreen, so without this the old one
 * leaves full screen as it unmounts and the new one starts small.
 *
 * The section reports itself with `useCarriedFullScreen`; the page calls `carryTo(nextId)`
 * just before it swaps.
 */
export function useKeepFullScreen(shownId: string | undefined) {
  /** The shown section's handOff while it is in full screen, otherwise null. */
  const handOff = useRef<(() => void) | null>(null)
  const shown = useRef(shownId)
  shown.current = shownId
  // Kept until the next section is on screen: it can take a moment to load.
  const [carried, setCarried] = useState<string | null>(null)
  useEffect(() => {
    if (carried && shownId === carried) setCarried(null)
  }, [carried, shownId])

  const carryTo = useCallback((nextId: string) => {
    if (!handOff.current || nextId === shown.current) return
    handOff.current()
    setCarried(nextId)
  }, [])

  return { handOff, carryTo, startFullScreen: (id: string) => carried === id }
}

export type KeepFullScreen = ReturnType<typeof useKeepFullScreen>

/** `useFullscreen` for a section that `useKeepFullScreen` can carry over to its replacement. */
export function useCarriedFullScreen(
  keep: KeepFullScreen | undefined,
  id: string,
  escBusy?: () => boolean,
  startExpanded = false,
) {
  const fs = useFullscreen(escBusy, !!keep?.startFullScreen(id) || startExpanded)
  useEffect(() => {
    if (!keep || !fs.expanded) return
    keep.handOff.current = fs.handOff
    return () => {
      keep.handOff.current = null
    }
  }, [fs.expanded])
  return fs
}
