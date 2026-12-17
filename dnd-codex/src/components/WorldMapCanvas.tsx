import { forwardRef, useEffect, useImperativeHandle, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'
import { Icon } from './Icon'
import { pinchStart, pinchMove, type PinchState } from '../lib/pinch'
import type { WorldPin } from '../db/types'

interface Transform {
  k: number
  tx: number
  ty: number
}

const MIN_K = 0.1
const MAX_K = 8
const clampK = (k: number) => Math.max(MIN_K, Math.min(MAX_K, k))

/** A pan/zoom image board with pins. Shared by the DM editor and the read-only
 *  player view; the DM passes `editable` to place and drag pins. Pins are stored
 *  as fractions of the image (0–1), so they stay put across zoom and resize. */
interface WorldMapCanvasProps {
  imageUrl: string | null
  width: number
  height: number
  pins: WorldPin[]
  editable?: boolean
  selectedPinId?: string | null
  onSelectPin?: (id: string | null) => void
  onAddPin?: (x: number, y: number) => void
  /** Editor only: while true, a click on empty map drops a pin. Off, a click adds nothing. */
  addingPins?: boolean
  onMovePin?: (id: string, x: number, y: number) => void
  /** True for a pin that opens a detail map (T-94). Those pins show a map glyph. */
  openable?: (pin: WorldPin) => boolean
  /** Open a pin's detail map. Viewers: a click. Editor: a double-click or Enter. */
  onOpenPin?: (pin: WorldPin) => void
}

export interface WorldMapCanvasHandle {
  /** The pin's center in the canvas's own pixel space, or null if the pin is unknown. */
  pinPoint(id: string): { x: number; y: number } | null
}

export const WorldMapCanvas = forwardRef<WorldMapCanvasHandle, WorldMapCanvasProps>(function WorldMapCanvas({
  imageUrl,
  width,
  height,
  pins,
  editable = false,
  selectedPinId = null,
  onSelectPin,
  onAddPin,
  addingPins = false,
  onMovePin,
  openable,
  onOpenPin,
}, handle) {
  const ref = useRef<HTMLDivElement>(null)
  const [t, setT] = useState<Transform>({ k: 1, tx: 0, ty: 0 })
  // Drag bookkeeping: panning the board vs dragging one pin.
  const drag = useRef<
    | { kind: 'pan'; startX: number; startY: number; t0: Transform; moved: boolean }
    | { kind: 'pin'; id: string; moved: boolean }
    | null
  >(null)
  // Active background pointers (for two-finger pinch zoom). Pins stop propagation,
  // so only board pointers land here.
  const pointers = useRef<Map<number, { x: number; y: number }>>(new Map())
  const pinch = useRef<PinchState | null>(null)

  const tRef = useRef(t)
  tRef.current = t
  const pinsRef = useRef(pins)
  pinsRef.current = pins
  // The editor's pop-up: shown on the selected pin when it opens a detail map.
  const selPin = editable && selectedPinId ? pins.find((p) => p.id === selectedPinId) : undefined
  const popupPin = selPin && openable?.(selPin) ? selPin : undefined
  const imgW = width || 1000
  const imgH = height || 700
  useImperativeHandle(handle, () => ({
    pinPoint(id) {
      const p = pinsRef.current.find((q) => q.id === id)
      if (!p) return null
      const cur = tRef.current
      return { x: cur.tx + p.x * imgW * cur.k, y: cur.ty + p.y * imgH * cur.k }
    },
  }), [imgW, imgH])

  // Fit the image to the container, centered. Shared by the auto-fit effect and
  // the "Fit" button.
  function fitView() {
    const el = ref.current
    if (!el || !imageUrl) return
    // Layout size, not getBoundingClientRect: the stage animates the layer's scale
    // while a detail map mounts, and a transformed rect would fit the image too small.
    const r = { width: el.clientWidth, height: el.clientHeight }
    const pad = 24
    const k = clampK(Math.min((r.width - pad) / imgW, (r.height - pad) / imgH))
    setT({ k, tx: (r.width - imgW * k) / 2, ty: (r.height - imgH * k) / 2 })
  }

  // Zoom by a factor around the container's center — the touch/mouse-agnostic
  // equivalent of the wheel zoom, driven by the on-screen +/- buttons.
  function zoomBy(f: number) {
    const el = ref.current
    if (!el) return
    const r = el.getBoundingClientRect()
    const cx = r.width / 2
    const cy = r.height / 2
    setT((prev) => {
      const k = clampK(prev.k * f)
      const ratio = k / prev.k
      return { k, tx: cx - (cx - prev.tx) * ratio, ty: cy - (cy - prev.ty) * ratio }
    })
  }

  // Fit the image to the container whenever the image (or its size) changes.
  useEffect(() => {
    fitView()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [imageUrl, imgW, imgH])

  // Wheel zoom around the cursor (non-passive so we can preventDefault).
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const onWheel = (e: WheelEvent) => {
      e.preventDefault()
      const r = el.getBoundingClientRect()
      const cx = e.clientX - r.left
      const cy = e.clientY - r.top
      setT((prev) => {
        const k = clampK(prev.k * Math.exp(-e.deltaY * 0.0015))
        const ratio = k / prev.k
        return { k, tx: cx - (cx - prev.tx) * ratio, ty: cy - (cy - prev.ty) * ratio }
      })
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  }, [])

  const toNorm = (clientX: number, clientY: number) => {
    const r = ref.current!.getBoundingClientRect()
    return {
      x: (clientX - r.left - t.tx) / (imgW * t.k),
      y: (clientY - r.top - t.ty) / (imgH * t.k),
    }
  }

  function onBackgroundDown(e: ReactPointerEvent) {
    if (e.button !== 0) return
    const el = e.currentTarget as HTMLElement
    el.setPointerCapture(e.pointerId)
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
    if (pointers.current.size === 2) {
      // Second finger down: start a pinch and cancel any in-progress pan.
      const [p1, p2] = [...pointers.current.values()]
      pinch.current = pinchStart(p1, p2, el.getBoundingClientRect(), t)
      drag.current = null
      return
    }
    drag.current = { kind: 'pan', startX: e.clientX, startY: e.clientY, t0: t, moved: false }
  }

  function onPinDown(e: ReactPointerEvent, id: string) {
    e.stopPropagation()
    if (editable) onSelectPin?.(id)
    if (!editable) return
    drag.current = { kind: 'pin', id, moved: false }
    ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
  }

  function onMove(e: ReactPointerEvent) {
    if (pointers.current.has(e.pointerId)) {
      pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
    }
    if (pinch.current && pointers.current.size >= 2) {
      const [p1, p2] = [...pointers.current.values()]
      setT(pinchMove(pinch.current, p1, p2, ref.current!.getBoundingClientRect(), clampK))
      return
    }
    const d = drag.current
    if (!d) return
    if (d.kind === 'pan') {
      const dx = e.clientX - d.startX
      const dy = e.clientY - d.startY
      if (Math.abs(dx) > 3 || Math.abs(dy) > 3) d.moved = true
      setT({ k: d.t0.k, tx: d.t0.tx + dx, ty: d.t0.ty + dy })
    } else if (d.kind === 'pin' && editable) {
      d.moved = true
      const n = toNorm(e.clientX, e.clientY)
      onMovePin?.(d.id, clamp01(n.x), clamp01(n.y))
    }
  }

  function onCancel(e: ReactPointerEvent) {
    pointers.current.delete(e.pointerId)
    pinch.current = null
    drag.current = null
  }

  function onUp(e: ReactPointerEvent) {
    pointers.current.delete(e.pointerId)
    if (pinch.current) {
      // Gesture ends when a finger lifts; don't let the lift be read as a click.
      if (pointers.current.size < 2) {
        pinch.current = null
        drag.current = null
      }
      return
    }
    const d = drag.current
    drag.current = null
    if (!d) return
    if (d.kind === 'pan' && !d.moved) {
      // A click on empty map: place a pin (edit mode) or clear selection.
      if (editable && addingPins && imageUrl && onAddPin) {
        const n = toNorm(e.clientX, e.clientY)
        if (n.x >= 0 && n.x <= 1 && n.y >= 0 && n.y <= 1) onAddPin(n.x, n.y)
      } else {
        onSelectPin?.(null)
      }
    }
  }

  return (
    <div
      ref={ref}
      className="worldmap-canvas"
      onPointerDown={onBackgroundDown}
      onPointerMove={onMove}
      onPointerUp={onUp}
      onPointerCancel={onCancel}
      style={{ cursor: editable && addingPins ? 'crosshair' : 'grab' }}
    >
      {imageUrl ? (
        <>
          <img
            src={imageUrl}
            alt=""
            draggable={false}
            style={{
              position: 'absolute',
              left: t.tx,
              top: t.ty,
              width: imgW * t.k,
              height: imgH * t.k,
              maxWidth: 'none',
              userSelect: 'none',
              pointerEvents: 'none',
            }}
          />
          {pins.map((p) => {
            const left = t.tx + p.x * imgW * t.k
            const top = t.ty + p.y * imgH * t.k
            const sel = p.id === selectedPinId
            const opens = !!openable?.(p)
            return (
              <button
                key={p.id}
                className={`worldmap-pin${sel ? ' selected' : ''}${opens ? ' has-detail' : ''}`}
                title={p.label || 'Pin'}
                onPointerDown={(e) => onPinDown(e, p.id)}
                onClick={(e) => {
                  e.stopPropagation()
                  if (!editable) {
                    if (opens) onOpenPin?.(p)
                    else onSelectPin?.(p.id)
                  } else if (opens && e.detail === 0) {
                    // Enter or Space on the focused pin (a click with no pointer).
                    onOpenPin?.(p)
                  }
                }}
                onDoubleClick={(e) => { e.stopPropagation(); if (editable && opens) onOpenPin?.(p) }}
                style={{ left, top, cursor: editable ? 'move' : 'pointer' }}
              >
                <span className="worldmap-pin-dot" style={{ background: p.color }} />
                {p.label && <span className="worldmap-pin-label">{p.label}</span>}
                {opens && <span className="worldmap-pin-detail" aria-label="Opens a detail map"><Icon name="map" size={12} color="inherit" /></span>}
              </button>
            )
          })}
          {editable && popupPin && (
            // Pointer events stop here so a tap on the pop-up never pans the board or clears the selection.
            <div
              className="worldmap-pin-popup"
              style={{ left: t.tx + popupPin.x * imgW * t.k, top: t.ty + popupPin.y * imgH * t.k }}
              onPointerDown={(e) => e.stopPropagation()}
              onPointerUp={(e) => e.stopPropagation()}
            >
              <button className="btn small" onClick={() => onOpenPin?.(popupPin)}>
                <Icon name="map" size={13} /> Open detailed map
              </button>
            </div>
          )}
        </>
      ) : (
        <div className="worldmap-empty-hint">No map image yet.</div>
      )}
      {imageUrl && (
        // stopPropagation so the buttons never reach the board's pan / drop-pin
        // pointer handlers (mirrors the battle map's zoom cluster).
        <div
          className="worldmap-zoom"
          onPointerDown={(e) => e.stopPropagation()}
          onPointerUp={(e) => e.stopPropagation()}
        >
          <button className="btn ghost small" onClick={() => zoomBy(1.2)} title="Zoom in">＋</button>
          <button className="btn ghost small" onClick={() => zoomBy(0.833)} title="Zoom out">－</button>
          <button className="btn ghost small" onClick={fitView} title="Fit the whole map">Fit</button>
        </div>
      )}
    </div>
  )
})

const clamp01 = (n: number) => Math.max(0, Math.min(1, n))
