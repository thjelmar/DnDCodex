import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type MutableRefObject, type ReactNode } from 'react'
import { tokenGlyphId, useTokenIconPaths } from '../lib/tokenIcons'
import type { SceneDrawing, SceneFog, SceneGrid, SceneTemplate, SceneToken, TemplateShape, TokenCombat } from '../db/types'
import { hitDrawing, makeDrawing, type DrawTool } from '../lib/drawings'
import { DrawingLayer } from './DrawingLayer'
import {
  MAX_TOKEN_SIZE,
  MIN_CELL_SCREEN,
  cellCenterPx,
  cellIsFree,
  cellKey,
  cellToPx,
  clampZoom,
  gridPath,
  initials,
  measureFeet,
  nearestFreeCell,
  pxToCell,
  snapCenterToCell,
  rotateTemplateBy,
  rotateTemplateTo,
  snapTemplateDir,
  snapTemplateOrigin,
  templateCells,
  templateGeom,
  templateHandlePx,
  templatePivotPx,
  templateRotates,
  tokenCenter,
  tokenRingWidth,
} from '../lib/tabletop'
import { conditionMeta } from '../lib/combat'
import { fitLabels, labelWidth, type LabelBox } from '../lib/tokenLabels'
import { conditionIcon } from '../lib/conditionIcons'
import { conditionArt, coverCondition, coverBox } from '../lib/conditionArt'
import { pinchStart, pinchMove, type PinchState } from '../lib/pinch'
import type { PingsApi } from '../lib/usePings'
import { FADE_MS, GLIDE_MS, useStill } from '../lib/motion'
import { PingLayer } from './PingLayer'
import { PingControls } from './PingControls'
import { useBoardPings } from './useBoardPings'

// The battle-map board: an SVG viewport with pan (drag the background), zoom
// (wheel, around the cursor), a map image, a calibratable square grid, and
// draggable tokens that snap to cells on drop. Controlled: the parent owns the
// scene and persists changes.

/** Pixels of the board that must stay on screen on every side while panning. */
const PAN_MARGIN = 80

type Drag =
  // `selectId` set = the press began on a token that can't be moved; a tap
  // (no pan) selects it (to show its card) instead of clearing the selection.
  | { kind: 'pan'; startX: number; startY: number; tx: number; ty: number; selectId?: string }
  | { kind: 'token'; id: string; dx: number; dy: number; moved: boolean }
  | { kind: 'align'; x1: number; y1: number }
  | { kind: 'resize'; id: string; left: number; top: number }
  | { kind: 'fog'; reveal: boolean }
  | { kind: 'draw' }
  | { kind: 'measure'; x1: number; y1: number }
  | { kind: 'template'; col: number; row: number }
  // Moving or turning a placed template (T-137). `ox`/`oy` is the origin's offset from the grab point (board px).
  | { kind: 'tmove'; id: string; ox: number; oy: number }
  | { kind: 'trot'; id: string }

interface Props {
  width: number
  height: number
  grid: SceneGrid
  tokens: SceneToken[]
  mapUrl: string | null
  /** Portrait data URLs by StoredImage id. */
  portraits: Record<string, string>
  selectedId: string | null
  onSelect: (id: string | null) => void
  onMoveToken: (id: string, col: number, row: number) => void
  onResizeToken: (id: string, size: number) => void
  onDeleteToken: (id: string) => void
  onOpenToken: (token: SceneToken) => void
  /** When true, dragging draws a box around map squares to set the grid. */
  aligning: boolean
  /** The finished align box, in board px. */
  onAlign: (box: { x1: number; y1: number; x2: number; y2: number }) => void
  /** Kept up to date with the board point at the center of the viewport. */
  centerRef?: MutableRefObject<{ x: number; y: number }>
  /** True while a phone shows this board in full screen: show the whole board on entering and on every resize (T-119). */
  fitWhole?: boolean
  /** False = viewer mode (players, DM preview): no resizing, deleting, or
   *  aligning; only tokens passing `canMoveToken` can be dragged. */
  editable?: boolean
  canMoveToken?: (t: SceneToken) => boolean
  /** Tokens to ring as "yours" (the player's own). */
  ownIds?: Set<string>
  /** Fog of war to render, or null for none. Covered cells are dimmed for the
   *  DM (editable) and opaque for players (viewer mode). */
  fog?: SceneFog | null
  /** When set, dragging the board paints fog instead of panning. */
  fogTool?: 'reveal' | 'hide' | null
  /** Brush radius in cells: 0 = one cell, 1 = 3×3, 2 = 5×5, … */
  fogBrush?: number
  /** Commit a painted stroke: reveal or hide the given cell keys. */
  onPaintFog?: (cellKeys: string[], reveal: boolean) => void
  /** Per-token combat overlay: HP bar / damage taken, conditions, active turn. */
  combat?: Record<string, TokenCombat>
  /** Placed area templates to render (spell areas etc.), or none. */
  templates?: SceneTemplate[]
  /** When set, clicking/dragging the board places a template of this shape. */
  templateTool?: { shape: TemplateShape; sizeFt: number; color: string; widthFt?: number; label?: string } | null
  /** Commit a placed template (origin in cells, plus aim for cone/line). */
  /** Which placed templates this viewer may move and rotate (T-137). Omit for none. */
  canEditTemplate?: (t: SceneTemplate) => boolean
  /** Commit a moved or rotated template: its new origin (cells) and aim. */
  onChangeTemplate?: (id: string, patch: { col: number; row: number; dir?: number }) => void
  /** Remove one placed template (only offered for those canEditTemplate allows). */
  onRemoveTemplate?: (id: string) => void
  onPlaceTemplate?: (t: { shape: TemplateShape; col: number; row: number; sizeFt: number; dir?: number; color: string; widthFt?: number; label?: string }) => void
  /** When true, dragging the board measures a distance in feet (ephemeral). */
  measureTool?: boolean
  /** Lines and shapes drawn on this map (T-268). */
  drawings?: SceneDrawing[] | null
  /** When set, one finger or the mouse draws or erases instead of panning. */
  drawTool?: DrawTool | null
  onDraw?: (drawing: SceneDrawing) => void
  onErase?: (ids: string[]) => void
  /** Content for a small card floated just above the selected token (its quick
   *  combat info / actions). Returning null shows nothing. The card is hidden
   *  while a board tool is active or the token is being dragged or resized. */
  renderTokenPanel?: (token: SceneToken) => ReactNode
  /** DM boards: draw a dashed ring on tokens that belong to a monster group. */
  showGroups?: boolean
  /** Pans (never zooms) so these tokens sit in the middle of the viewport. Runs each time `seq` changes. */
  focus?: { ids: string[]; seq: number } | null
  /** Shared pings and colored cursors (T-102). Omit for a board with neither. */
  pings?: PingsApi
  /** Live token drags (T-181): whether this board shares a drag of `t` over
   *  `cell` with everyone in the session. Omit to share none. Other users'
   *  drags (from `pings`) always show on tokens this board has. */
  shareDrag?: (t: SceneToken, cell: { col: number; row: number }) => boolean
  /** Extra SVG layers drawn above the map and grid and below templates, fog and
   *  tokens: the light tint, terrain and the range ring (T-103). */
  overlays?: ReactNode
  /** The wall editor is on (T-247): a tap on empty board goes to `onBoardTap`, tokens can't be grabbed. */
  wallTool?: boolean
  /** A token being dragged, at the cell it is over; null when the drag ends (automatic fog). */
  onDragToken?: (drag: { id: string; col: number; row: number } | null) => void
  /** A tap (not a drag) on empty board while `wallTool` is on, in board px. */
  onBoardTap?: (p: { x: number; y: number }, mods: { alt: boolean }) => void
  /** The pointer's board position while `wallTool` is on, or null when it leaves. */
  onBoardHover?: (p: { x: number; y: number } | null) => void
  /** A right-click on the board while wallTool is on (T-252): ends the wall run; the browser menu stays closed. */
  onBoardContext?: () => void
  /** "Reduce effects for everyone" (T-250): tokens and fog change at once. */
  calm?: boolean
  /** Which map this is, so a board that stays mounted never glides or fades across two maps. */
  motionKey?: string
}

/** A token's drawn radius: its footprint less a thin margin. */
function tokenRadius(grid: SceneGrid, t: SceneToken): number {
  return (t.size * grid.cellPx) / 2 - Math.max(1.5, grid.cellPx * 0.05)
}

/** Height of the HP bar under a token of radius `r`. */
function hpBarHeight(r: number): number {
  return Math.max(3.5, r * 0.16)
}

/**
 * A subtle rounded background behind a token's name/damage text, centered on
 * the token (x=0), so where two tokens sit side by side their labels each stay
 * readable instead of blending together. The text is drawn on top of this.
 * Width is estimated from the text length (no per-token DOM measuring, so it
 * scales with the zoom-dependent font for free).
 */
function LabelPill({ text, y, fontSize, color, className }: { text: string; y: number; fontSize: number; color?: string; className?: string }) {
  const w = labelWidth(text, fontSize)
  const h = fontSize * 1.4
  return (
    <rect
      className={`tabletop-label-bg${className ? ` ${className}` : ''}`}
      x={-w / 2}
      y={y - fontSize * 0.16}
      width={w}
      height={h}
      rx={h / 2}
      // Outline the pill in the token's own color, so each label reads as part
      // of its token. Constant on-screen width, like the rest of the board.
      stroke={color}
      strokeWidth={color ? 1.5 : undefined}
      vectorEffect={color ? 'non-scaling-stroke' : undefined}
      pointerEvents="none"
    />
  )
}

export function Tabletop({
  width,
  height,
  grid,
  tokens,
  mapUrl,
  portraits,
  selectedId,
  onSelect,
  onMoveToken,
  onResizeToken,
  onDeleteToken,
  onOpenToken,
  aligning,
  onAlign,
  centerRef,
  fitWhole = false,
  editable = true,
  canMoveToken,
  ownIds,
  fog,
  fogTool,
  fogBrush = 0,
  onPaintFog,
  combat,
  templates,
  templateTool,
  onPlaceTemplate,
  canEditTemplate,
  onChangeTemplate,
  onRemoveTemplate,
  measureTool = false,
  drawings,
  drawTool,
  onDraw,
  onErase,
  renderTokenPanel,
  showGroups = false,
  focus = null,
  pings,
  shareDrag,
  overlays,
  wallTool,
  onBoardTap,
  onDragToken,
  onBoardHover,
  onBoardContext,
  calm,
  motionKey = '',
}: Props) {
  const still = useStill(calm)
  const iconPaths = useTokenIconPaths()
  const clampRef = useRef<(tx: number, ty: number, k: number) => { tx: number; ty: number }>((tx, ty) => ({ tx, ty }))
  const movable = (t: SceneToken) => (canMoveToken ? canMoveToken(t) : editable)
  const wrapRef = useRef<HTMLDivElement>(null)
  const maskId = useId()
  const [transform, setTransform] = useState({ k: 1, tx: 0, ty: 0 })
  const drag = useRef<Drag | null>(null)
  // Active board pointers + the in-progress two-finger pinch (pan mode only;
  // tokens and the drawing tools stop propagation or return before this).
  const pointers = useRef<Map<number, { x: number; y: number }>>(new Map())
  const pinch = useRef<PinchState | null>(null)
  // Live position of a token being dragged (board px, center) and the align box.
  const [dragPos, setDragPos] = useState<{ id: string; x: number; y: number } | null>(null)
  const [box, setBox] = useState<{ x1: number; y1: number; x2: number; y2: number } | null>(null)
  // Live footprint while dragging a token's resize handle.
  const [resizing, setResizing] = useState<{ id: string; size: number } | null>(null)
  // Cells painted in the current fog stroke (applied to the mask live, committed
  // to the parent on pointer-up).
  const [fogStroke, setFogStroke] = useState<{ reveal: boolean; cells: Set<string> } | null>(null)
  // Cell under the cursor while in fog mode (for the brush-size preview outline).
  const [fogHover, setFogHover] = useState<{ col: number; row: number } | null>(null)
  const fogLastCell = useRef<string | null>(null)
  // The stroke being drawn (board px), or the drawings an eraser swipe has touched so far.
  // Refs hold the truth between renders; the state redraws the board.
  const strokeRef = useRef<[number, number][]>([])
  const erasedRef = useRef<Set<string>>(new Set())
  const [stroke, setStroke] = useState<[number, number][] | null>(null)
  const [erased, setErased] = useState<Set<string> | null>(null)
  // Live ruler endpoints (board px) while measuring; null when idle.
  const [measure, setMeasure] = useState<{ x1: number; y1: number; x2: number; y2: number } | null>(null)
  // The placed template picked for moving and turning, and its live position mid-drag.
  const [selTpl, setSelTpl] = useState<string | null>(null)
  const [tplDrag, setTplDrag] = useState<{ id: string; col: number; row: number; dir?: number } | null>(null)
  // Live template being aimed (origin cell + current aim point) while placing.
  const [templateAim, setTemplateAim] = useState<{ col: number; row: number; ax: number; ay: number } | null>(null)

  const toBoard = (clientX: number, clientY: number) => {
    const rect = wrapRef.current!.getBoundingClientRect()
    return {
      x: (clientX - rect.left - transform.tx) / transform.k,
      y: (clientY - rect.top - transform.ty) / transform.k,
    }
  }

  // Cells a brush stroke touches at (col,row): a square of side 2·fogBrush+1.
  const brushRadius = Math.max(0, Math.round(fogBrush))
  const brushKeys = (col: number, row: number): string[] => {
    const keys: string[] = []
    for (let dc = -brushRadius; dc <= brushRadius; dc++)
      for (let dr = -brushRadius; dr <= brushRadius; dr++) keys.push(cellKey(col + dc, row + dr))
    return keys
  }
  // Drop the brush preview when leaving fog mode.
  useEffect(() => {
    if (!fogTool) setFogHover(null)
  }, [fogTool])
  // Picking a token drops the template pick (and a deleted template drops its own).
  useEffect(() => {
    if (selectedId) setSelTpl(null)
  }, [selectedId])
  useEffect(() => {
    if (selTpl && !templates?.some((t) => t.id === selTpl)) setSelTpl(null)
  }, [templates, selTpl])
  // Drop the in-progress ruler / template preview when leaving those modes.
  useEffect(() => {
    if (!measureTool) setMeasure(null)
  }, [measureTool])
  useEffect(() => {
    if (!templateTool) setTemplateAim(null)
  }, [templateTool])

  /**
   * Keep the board from leaving the viewport: at least PAN_MARGIN px of it (or
   * half the viewport, in a tiny pane) stays on screen on every side. Applied to
   * pan, pinch, wheel and the zoom buttons.
   */
  function clampPan(tx: number, ty: number, k: number): { tx: number; ty: number } {
    const el = wrapRef.current
    if (!el) return { tx, ty }
    const w = el.clientWidth
    const h = el.clientHeight
    const m = Math.min(PAN_MARGIN, w / 2, h / 2)
    return {
      tx: Math.min(w - m, Math.max(m - width * k, tx)),
      ty: Math.min(h - m, Math.max(m - height * k, ty)),
    }
  }
  clampRef.current = clampPan

  /** Show the whole board (the Fit button). */
  function fit() {
    const el = wrapRef.current
    if (!el) return
    const { clientWidth: w, clientHeight: h } = el
    const k = clampZoom(Math.min(w / width, h / height) * 0.95)
    setTransform({ k, tx: (w - width * k) / 2, ty: (h - height * k) / 2 })
  }

  /**
   * The opening view: the whole board, unless that would shrink squares below a
   * usable size (a big map in a small pane). Then zoom to MIN_CELL_SCREEN px per
   * square, centered on the tokens (or the board's middle if there are none).
   */
  function initialView() {
    const el = wrapRef.current
    if (!el) return
    const { clientWidth: w, clientHeight: h } = el
    const fitK = clampZoom(Math.min(w / width, h / height) * 0.95)
    if (fitK * grid.cellPx >= MIN_CELL_SCREEN) return fit()
    const k = clampZoom(MIN_CELL_SCREEN / grid.cellPx)
    let cx = width / 2
    let cy = height / 2
    const ts = tokensRef.current
    if (ts.length) {
      const cs = ts.map((t) => tokenCenter(grid, t))
      const xs = cs.map((c) => c.x)
      const ys = cs.map((c) => c.y)
      cx = (Math.min(...xs) + Math.max(...xs)) / 2
      cy = (Math.min(...ys) + Math.max(...ys)) / 2
    }
    setTransform({ k, tx: w / 2 - cx * k, ty: h / 2 - cy * k })
  }
  const tokensRef = useRef(tokens)
  tokensRef.current = tokens
  // Opening view on first render and whenever the board size changes.
  useEffect(initialView, [width, height]) // eslint-disable-line react-hooks/exhaustive-deps
  // ...and when the viewport itself is resized (full screen, panel toggled).
  const fitRef = useRef(initialView)
  fitRef.current = fitWhole ? fit : initialView
  // A phone entering full screen: fit the whole board once the layout has settled (T-119).
  useEffect(() => {
    if (!fitWhole) return
    let id2 = 0
    const id1 = requestAnimationFrame(() => { id2 = requestAnimationFrame(() => fitRef.current()) })
    return () => { cancelAnimationFrame(id1); cancelAnimationFrame(id2) }
  }, [fitWhole])
  useEffect(() => {
    const el = wrapRef.current
    if (!el || typeof ResizeObserver === 'undefined') return
    let last = { w: el.clientWidth, h: el.clientHeight }
    const ro = new ResizeObserver(() => {
      const w = el.clientWidth
      const h = el.clientHeight
      if (Math.abs(w - last.w) > 40 || Math.abs(h - last.h) > 40) {
        last = { w, h }
        fitRef.current()
      }
    })
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  // Focus: pan to the token (or the middle of a group), keeping the zoom.
  const focusSeq = focus?.seq
  useEffect(() => {
    const el = wrapRef.current
    if (!el || !focus || focus.seq === 0) return
    const ts = tokensRef.current.filter((t) => focus.ids.includes(t.id))
    if (ts.length === 0) return
    const cs = ts.map((t) => tokenCenter(grid, t))
    const cx = cs.reduce((a, c) => a + c.x, 0) / cs.length
    const cy = cs.reduce((a, c) => a + c.y, 0) / cs.length
    setTransform((tr) => ({ k: tr.k, ...clampRef.current(el.clientWidth / 2 - cx * tr.k, el.clientHeight / 2 - cy * tr.k, tr.k) }))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusSeq])

  useEffect(() => {
    const el = wrapRef.current
    if (!el || !centerRef) return
    centerRef.current = {
      x: (el.clientWidth / 2 - transform.tx) / transform.k,
      y: (el.clientHeight / 2 - transform.ty) / transform.k,
    }
  }, [transform, centerRef])

  // Wheel zoom needs a non-passive listener so preventDefault stops page scroll.
  useEffect(() => {
    const el = wrapRef.current
    if (!el) return
    const onWheel = (e: WheelEvent) => {
      e.preventDefault()
      const rect = el.getBoundingClientRect()
      const mx = e.clientX - rect.left
      const my = e.clientY - rect.top
      const factor = Math.exp(-e.deltaY * 0.0015)
      setTransform((t) => {
        const k = clampZoom(t.k * factor)
        return { k, ...clampRef.current(mx - ((mx - t.tx) / t.k) * k, my - ((my - t.ty) / t.k) * k, k) }
      })
    }
    // Safari's own page-pinch gesture events: stop them so a pinch on the board
    // never zooms or scrolls the page.
    const stop = (e: Event) => e.preventDefault()
    // iOS Safari does not always honor `touch-action: none` inside a scrolling page.
    // Cancel touch scrolling ourselves (non-passive listeners) whenever a second
    // finger is down or a pan, token drag or pinch is under way.
    const holdTouch = (e: TouchEvent) => {
      if (e.touches.length >= 2 || drag.current || pinch.current) e.preventDefault()
    }
    const holdTouchStart = (e: TouchEvent) => {
      if (e.touches.length >= 2) e.preventDefault()
    }
    el.addEventListener('touchstart', holdTouchStart, { passive: false })
    el.addEventListener('touchmove', holdTouch, { passive: false })
    el.addEventListener('wheel', onWheel, { passive: false })
    el.addEventListener('gesturestart', stop)
    el.addEventListener('gesturechange', stop)
    return () => {
      el.removeEventListener('touchstart', holdTouchStart)
      el.removeEventListener('touchmove', holdTouch)
      el.removeEventListener('wheel', onWheel)
      el.removeEventListener('gesturestart', stop)
      el.removeEventListener('gesturechange', stop)
    }
  }, [])

  function zoomBy(f: number) {
    const el = wrapRef.current
    if (!el) return
    const mx = el.clientWidth / 2
    const my = el.clientHeight / 2
    setTransform((t) => {
      const k = clampZoom(t.k * f)
      return { k, ...clampPan(mx - ((mx - t.tx) / t.k) * k, my - ((my - t.ty) / t.k) * k, k) }
    })
  }

  /** Mark every drawing the eraser passes over on its way from the last point to (x, y). */
  function eraseTo(x: number, y: number) {
    const from = strokeRef.current[0] ?? [x, y]
    strokeRef.current = [[x, y]]
    // A finger-sized reach on screen, whatever the zoom.
    const radius = 12 / transform.k / grid.cellPx
    const steps = Math.max(1, Math.ceil(Math.hypot(x - from[0], y - from[1]) / (radius * grid.cellPx)))
    let found = false
    for (let i = 0; i <= steps; i++) {
      const cx = (from[0] + ((x - from[0]) * i) / steps - grid.offsetX) / grid.cellPx
      const cy = (from[1] + ((y - from[1]) * i) / steps - grid.offsetY) / grid.cellPx
      for (const d of drawings ?? []) {
        if (erasedRef.current.has(d.id) || !hitDrawing(d, cx, cy, radius)) continue
        erasedRef.current.add(d.id)
        found = true
      }
    }
    if (found) setErased(new Set(erasedRef.current))
  }

  function onBgPointerDown(e: React.PointerEvent) {
    if (e.button !== 0) return
    wrapRef.current?.focus({ preventScroll: true })
    ;(e.currentTarget as Element).setPointerCapture?.(e.pointerId)
    if (drawTool) {
      const p = toBoard(e.clientX, e.clientY)
      drag.current = { kind: 'draw' }
      strokeRef.current = []
      erasedRef.current = new Set()
      if (drawTool.tool === 'erase') eraseTo(p.x, p.y)
      else {
        strokeRef.current = [[p.x, p.y]]
        setStroke([[p.x, p.y]])
      }
      return
    }
    if (measureTool) {
      const p = toBoard(e.clientX, e.clientY)
      drag.current = { kind: 'measure', x1: p.x, y1: p.y }
      setMeasure({ x1: p.x, y1: p.y, x2: p.x, y2: p.y })
      return
    }
    if (templateTool) {
      const p = toBoard(e.clientX, e.clientY)
      // Snap the origin to the CENTER of the cell under the cursor (+0.5), not the
      // grid intersection — a spell area reads more accurately when it emanates
      // from a square rather than a corner.
      const col = Math.floor((p.x - grid.offsetX) / grid.cellPx) + 0.5
      const row = Math.floor((p.y - grid.offsetY) / grid.cellPx) + 0.5
      drag.current = { kind: 'template', col, row }
      setTemplateAim({ col, row, ax: p.x, ay: p.y })
      return
    }
    if (fogTool) {
      const p = toBoard(e.clientX, e.clientY)
      const c = pxToCell(grid, p.x, p.y)
      fogLastCell.current = cellKey(c.col, c.row)
      drag.current = { kind: 'fog', reveal: fogTool === 'reveal' }
      setFogStroke({ reveal: fogTool === 'reveal', cells: new Set(brushKeys(c.col, c.row)) })
      return
    }
    if (aligning) {
      const p = toBoard(e.clientX, e.clientY)
      drag.current = { kind: 'align', x1: p.x, y1: p.y }
      setBox({ x1: p.x, y1: p.y, x2: p.x, y2: p.y })
      return
    }
    drag.current = { kind: 'pan', startX: e.clientX, startY: e.clientY, tx: transform.tx, ty: transform.ty }
  }

  /** Abandon whatever one finger was doing (token drag, fog stroke, ruler, ...). */
  function cancelStroke() {
    endSharedDrag()
    drag.current = null
    fogLastCell.current = null
    setDragPos(null)
    onDragToken?.(null)
    setBox(null)
    setResizing(null)
    setFogStroke(null)
    setStroke(null)
    setErased(null)
    setMeasure(null)
    setTemplateAim(null)
    setTplDrag(null)
  }

  // Live token drags (T-181): the token whose drag is going out, if any. The
  // shared point is the snapped cell's center, the spot the dragger sees.
  const sharing = useRef<string | null>(null)
  const snappedCenter = (t: SceneToken, x: number, y: number) => {
    const raw = snapCenterToCell(grid, x, y, t.size)
    const cell = nearestFreeCell(tokens, t.id, raw.col, raw.row, t.size)
    const px = cellToPx(grid, cell.col, cell.row)
    const half = (t.size * grid.cellPx) / 2
    return { cell, x: px.x + half, y: px.y + half }
  }
  function shareDragAt(id: string, x: number, y: number) {
    const t = tokens.find((tk) => tk.id === id)
    if (!pings || !shareDrag || !t) return
    const s = snappedCenter(t, x, y)
    if (!shareDrag(t, s.cell)) return endSharedDrag() // e.g. into fog: players lose sight of it
    sharing.current = id
    pings.sendDrag(id, s.x, s.y, false)
  }
  /** End the shared drag: at the drop point, or back at the token's place. */
  function endSharedDrag(at?: { x: number; y: number }) {
    const id = sharing.current
    sharing.current = null
    const t = id ? tokens.find((tk) => tk.id === id) : undefined
    if (!pings || !id || !t) return
    const p = at ?? tokenCenter(grid, t)
    pings.sendDrag(id, p.x, p.y, true)
  }

  // Pings and colored cursors: right click, long press, Ping tool, P key.
  useBoardPings(wrapRef, {
    pings,
    toBoard,
    blocked: aligning || !!fogTool || !!drawTool || measureTool || !!templateTool,
    editing: aligning || !!fogTool || !!drawTool || measureTool || !!templateTool || !!wallTool,
    claim: () => {
      cancelStroke()
      pointers.current.clear()
      pinch.current = null
    },
    center: () => {
      const el = wrapRef.current
      return el ? { x: (el.clientWidth / 2 - transform.tx) / transform.k, y: (el.clientHeight / 2 - transform.ty) / transform.k } : { x: 0, y: 0 }
    },
  })

  /**
   * Two-finger pinch, tracked before any child sees the press so it works
   * wherever the fingers land (board, token, any tool). A pinch zooms about the
   * midpoint of the two fingers and pans with it. It is ignored when the first
   * finger is dragging or resizing a token: that finger keeps dragging it.
   * Mouse input never starts one.
   */
  function onViewPointerDownCapture(e: React.PointerEvent) {
    if (e.pointerType === 'mouse') return
    // The first finger of a gesture clears any entry a lost pointerup left behind.
    if (e.isPrimary) {
      pointers.current.clear()
      pinch.current = null
    }
    if (pinch.current) {
      // A third finger does nothing and reaches no child.
      e.stopPropagation()
      return
    }
    const d = drag.current
    if (pointers.current.size >= 1 && d && (d.kind === 'token' || d.kind === 'resize' || d.kind === 'tmove' || d.kind === 'trot')) return
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
    if (pointers.current.size !== 2) return
    const view = e.currentTarget as HTMLElement
    const [p1, p2] = [...pointers.current.values()]
    cancelStroke()
    pinch.current = pinchStart(p1, p2, view.getBoundingClientRect(), transform)
    for (const id of pointers.current.keys()) {
      try {
        view.setPointerCapture(id)
      } catch {
        /* the pointer is already gone */
      }
    }
    e.stopPropagation()
  }

  function onTokenPointerDown(e: React.PointerEvent, t: SceneToken) {
    // In a board tool mode (fog paint, measure, template) let the press fall
    // through to the background handler instead of grabbing the token.
    if (e.button !== 0 || aligning || fogTool || drawTool || measureTool || templateTool || wallTool) return
    // Non-movable tokens can't be dragged, but a tap still selects one (to show
    // its status card) while a drag still pans the board.
    if (!movable(t)) {
      e.stopPropagation()
      drag.current = { kind: 'pan', startX: e.clientX, startY: e.clientY, tx: transform.tx, ty: transform.ty, selectId: t.id }
      return
    }
    e.stopPropagation()
    wrapRef.current?.focus({ preventScroll: true })
    ;(e.currentTarget as Element).setPointerCapture?.(e.pointerId)
    const c = tokenCenter(grid, t)
    const p = toBoard(e.clientX, e.clientY)
    drag.current = { kind: 'token', id: t.id, dx: c.x - p.x, dy: c.y - p.y, moved: false }
    onSelect(t.id)
  }

  function onHandlePointerDown(e: React.PointerEvent, t: SceneToken) {
    if (e.button !== 0) return
    e.stopPropagation()
    ;(e.currentTarget as Element).setPointerCapture?.(e.pointerId)
    const p = cellToPx(grid, t.col, t.row)
    drag.current = { kind: 'resize', id: t.id, left: p.x, top: p.y }
    setResizing({ id: t.id, size: t.size })
  }

  // A placed template the viewer may change (T-137): its drag state overrides the stored position.
  const tplLive = (tpl: SceneTemplate): SceneTemplate => (tplDrag && tplDrag.id === tpl.id ? { ...tpl, col: tplDrag.col, row: tplDrag.row, dir: tplDrag.dir } : tpl)
  const toolBusy = aligning || !!fogTool || !!drawTool || measureTool || !!templateTool || !!wallTool

  function onTemplatePointerDown(e: React.PointerEvent, tpl: SceneTemplate) {
    if (e.button !== 0 || toolBusy || !canEditTemplate?.(tpl)) return
    // Keep the press off the board so a drag moves the template and never pans the map.
    e.stopPropagation()
    wrapRef.current?.focus({ preventScroll: true })
    ;(e.currentTarget as Element).setPointerCapture?.(e.pointerId)
    const origin = { x: grid.offsetX + tpl.col * grid.cellPx, y: grid.offsetY + tpl.row * grid.cellPx }
    const p = toBoard(e.clientX, e.clientY)
    drag.current = { kind: 'tmove', id: tpl.id, ox: origin.x - p.x, oy: origin.y - p.y }
    setSelTpl(tpl.id)
    onSelect(null)
  }

  function onTemplateHandlePointerDown(e: React.PointerEvent, tpl: SceneTemplate) {
    if (e.button !== 0 || !canEditTemplate?.(tpl)) return
    e.stopPropagation()
    ;(e.currentTarget as Element).setPointerCapture?.(e.pointerId)
    drag.current = { kind: 'trot', id: tpl.id }
    setTplDrag({ id: tpl.id, col: tpl.col, row: tpl.row, dir: tpl.dir })
  }

  function commitTemplate(id: string, patch: { col: number; row: number; dir?: number }) {
    const cur = templates?.find((t) => t.id === id)
    if (!cur) return
    if (patch.col === cur.col && patch.row === cur.row && patch.dir === cur.dir) return
    onChangeTemplate?.(id, patch)
  }

  function onPointerMove(e: React.PointerEvent) {
    if (pointers.current.has(e.pointerId)) {
      pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
    }
    if (pinch.current && pointers.current.size >= 2) {
      const [p1, p2] = [...pointers.current.values()]
      const next = pinchMove(pinch.current, p1, p2, (e.currentTarget as Element).getBoundingClientRect(), clampZoom)
      setTransform({ k: next.k, ...clampPan(next.tx, next.ty, next.k) })
      return
    }
    const d = drag.current
    if (wallTool && onBoardHover && e.pointerType === 'mouse') onBoardHover(toBoard(e.clientX, e.clientY))
    if (!d) {
      // Not dragging: while in fog mode, track the hovered cell for the brush preview.
      if (fogTool) {
        const p = toBoard(e.clientX, e.clientY)
        const c = pxToCell(grid, p.x, p.y)
        setFogHover((h) => (h && h.col === c.col && h.row === c.row ? h : c))
      }
      return
    }
    if (d.kind === 'resize') {
      // Size follows the handle: the footprint is anchored at the top-left cell.
      const p = toBoard(e.clientX, e.clientY)
      const span = Math.max(p.x - d.left, p.y - d.top) / grid.cellPx
      setResizing({ id: d.id, size: Math.min(MAX_TOKEN_SIZE, Math.max(1, Math.round(span))) })
    } else if (d.kind === 'pan') {
      setTransform((t) => ({ ...t, ...clampPan(d.tx + (e.clientX - d.startX), d.ty + (e.clientY - d.startY), t.k) }))
    } else if (d.kind === 'token') {
      const p = toBoard(e.clientX, e.clientY)
      d.moved = true
      setDragPos({ id: d.id, x: p.x + d.dx, y: p.y + d.dy })
      shareDragAt(d.id, p.x + d.dx, p.y + d.dy)
      const held = onDragToken && tokens.find((tk) => tk.id === d.id)
      if (held) onDragToken({ id: d.id, ...snapCenterToCell(grid, p.x + d.dx, p.y + d.dy, held.size) })
    } else if (d.kind === 'fog') {
      const p = toBoard(e.clientX, e.clientY)
      const c = pxToCell(grid, p.x, p.y)
      const key = cellKey(c.col, c.row)
      if (key === fogLastCell.current) return
      fogLastCell.current = key
      setFogStroke((s) => {
        if (!s) return s
        const next = new Set(s.cells)
        for (const k of brushKeys(c.col, c.row)) next.add(k)
        return { ...s, cells: next }
      })
    } else if (d.kind === 'draw') {
      const p = toBoard(e.clientX, e.clientY)
      if (drawTool?.tool === 'erase') eraseTo(p.x, p.y)
      else {
        // A shape needs only its two ends; the pen keeps the whole path.
        strokeRef.current = drawTool?.tool === 'pen' ? [...strokeRef.current, [p.x, p.y]] : [strokeRef.current[0], [p.x, p.y]]
        setStroke(strokeRef.current)
      }
    } else if (d.kind === 'measure') {
      const p = toBoard(e.clientX, e.clientY)
      setMeasure({ x1: d.x1, y1: d.y1, x2: p.x, y2: p.y })
    } else if (d.kind === 'tmove') {
      const cur = templates?.find((t) => t.id === d.id)
      if (!cur) return
      const p = toBoard(e.clientX, e.clientY)
      const c = snapTemplateOrigin(grid, p.x + d.ox, p.y + d.oy)
      setTplDrag({ id: d.id, col: c.col, row: c.row, dir: cur.dir })
    } else if (d.kind === 'trot') {
      const cur = templates?.find((t) => t.id === d.id)
      if (!cur) return
      const p = toBoard(e.clientX, e.clientY)
      const pv = templatePivotPx(grid, cur)
      const raw = Math.atan2(p.y - pv.y, p.x - pv.x)
      // Steps of 15 degrees; hold Shift for a free angle.
      const dir = e.shiftKey ? raw : snapTemplateDir(raw)
      setTplDrag({ id: d.id, ...rotateTemplateTo(grid, cur, dir) })
    } else if (d.kind === 'template') {
      const p = toBoard(e.clientX, e.clientY)
      setTemplateAim({ col: d.col, row: d.row, ax: p.x, ay: p.y })
    } else {
      const p = toBoard(e.clientX, e.clientY)
      setBox({ x1: d.x1, y1: d.y1, x2: p.x, y2: p.y })
    }
  }

  function onPointerCancel(e: React.PointerEvent) {
    pointers.current.delete(e.pointerId)
    if (pointers.current.size < 2) pinch.current = null
    cancelStroke()
  }

  function onPointerUp(e: React.PointerEvent) {
    pointers.current.delete(e.pointerId)
    if (pinch.current) {
      // A finger lifted: end the pinch (don't let it read as a tap/select).
      if (pointers.current.size < 2) {
        pinch.current = null
        drag.current = null
      }
      return
    }
    const d = drag.current
    drag.current = null
    if (!d) return
    if (d.kind === 'resize') {
      const t = tokens.find((x) => x.id === d.id)
      if (t && resizing && resizing.size !== t.size) onResizeToken(t.id, resizing.size)
      setResizing(null)
    } else if (d.kind === 'pan') {
      // A click (not a pan) selects the token it began on, or clears the
      // selection when it began on empty board.
      if (Math.hypot(e.clientX - d.startX, e.clientY - d.startY) < 4) {
        onSelect(d.selectId ?? null)
        setSelTpl(null)
        if (wallTool && !d.selectId) onBoardTap?.(toBoard(e.clientX, e.clientY), { alt: e.altKey })
      }
    } else if (d.kind === 'token') {
      const t = tokens.find((x) => x.id === d.id)
      if (t && d.moved && dragPos && dragPos.id === d.id) {
        const raw = snapCenterToCell(grid, dragPos.x, dragPos.y, t.size)
        // Land on the nearest open cell so tokens don't stack (overlapping labels).
        const cell = nearestFreeCell(tokens, t.id, raw.col, raw.row, t.size)
        if (cell.col !== t.col || cell.row !== t.row) onMoveToken(t.id, cell.col, cell.row)
        if (sharing.current === t.id) {
          const half = (t.size * grid.cellPx) / 2
          const px = cellToPx(grid, cell.col, cell.row)
          endSharedDrag({ x: px.x + half, y: px.y + half })
        }
      }
      endSharedDrag()
      setDragPos(null)
      onDragToken?.(null)
    } else if (d.kind === 'tmove' || d.kind === 'trot') {
      if (tplDrag && tplDrag.id === d.id) commitTemplate(d.id, { col: tplDrag.col, row: tplDrag.row, dir: tplDrag.dir })
      setTplDrag(null)
    } else if (d.kind === 'fog') {
      if (fogStroke && fogStroke.cells.size) onPaintFog?.([...fogStroke.cells], fogStroke.reveal)
      setFogStroke(null)
    } else if (d.kind === 'draw') {
      if (drawTool?.tool === 'erase') {
        if (erasedRef.current.size) onErase?.([...erasedRef.current])
      } else if (drawTool) {
        const made = makeDrawing(crypto.randomUUID(), drawTool.tool, strokeRef.current, drawTool, grid)
        if (made) onDraw?.(made)
      }
      setStroke(null)
      setErased(null)
    } else if (d.kind === 'measure') {
      setMeasure(null) // ephemeral: the ruler shows while dragging, then clears
    } else if (d.kind === 'template') {
      if (templateTool) {
        const ox = grid.offsetX + d.col * grid.cellPx
        const oy = grid.offsetY + d.row * grid.cellPx
        const p = toBoard(e.clientX, e.clientY)
        const dir = templateTool.shape === 'circle' ? undefined : Math.atan2(p.y - oy, p.x - ox)
        onPlaceTemplate?.({ shape: templateTool.shape, col: d.col, row: d.row, sizeFt: templateTool.sizeFt, dir, color: templateTool.color, widthFt: templateTool.widthFt, label: templateTool.label })
      }
      setTemplateAim(null)
    } else if (box) {
      setBox(null)
      if (Math.abs(box.x2 - box.x1) >= 8 && Math.abs(box.y2 - box.y1) >= 8) onAlign(box)
    }
  }

  function onKeyDown(e: React.KeyboardEvent) {
    const tp = selTpl ? templates?.find((x) => x.id === selTpl) : undefined
    if (tp && canEditTemplate?.(tp) && !toolBusy) {
      const arrows: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }
      if (arrows[e.key]) {
        e.preventDefault()
        const [dc, dr] = arrows[e.key]
        onChangeTemplate?.(tp.id, { col: tp.col + dc, row: tp.row + dr, dir: tp.dir })
        return
      }
      if ((e.key === '[' || e.key === ']' || e.key.toLowerCase() === 'r') && templateRotates(tp)) {
        e.preventDefault()
        const back = e.key === '[' || (e.key.toLowerCase() === 'r' && e.shiftKey)
        onChangeTemplate?.(tp.id, rotateTemplateBy(grid, tp, back ? -15 : 15))
        return
      }
      if ((e.key === 'Delete' || e.key === 'Backspace') && onRemoveTemplate) {
        e.preventDefault()
        onRemoveTemplate(tp.id)
        setSelTpl(null)
        return
      }
      if (e.key === 'Escape') {
        setSelTpl(null)
        return
      }
    }
    const t = tokens.find((x) => x.id === selectedId)
    if (!t || !movable(t)) return
    const moves: Record<string, [number, number]> = {
      ArrowLeft: [-1, 0],
      ArrowRight: [1, 0],
      ArrowUp: [0, -1],
      ArrowDown: [0, 1],
    }
    if (moves[e.key]) {
      e.preventDefault()
      const [dc, dr] = moves[e.key]
      // Don't nudge onto a cell another token holds.
      if (cellIsFree(tokens, t.id, t.col + dc, t.row + dr, t.size)) onMoveToken(t.id, t.col + dc, t.row + dr)
    } else if (!editable) {
      if (e.key === 'Escape') onSelect(null)
    } else if (e.key === '+' || e.key === '=') {
      e.preventDefault()
      onResizeToken(t.id, Math.min(MAX_TOKEN_SIZE, t.size + 1))
    } else if (e.key === '-' || e.key === '_') {
      e.preventDefault()
      onResizeToken(t.id, Math.max(1, t.size - 1))
    } else if (e.key === 'Delete' || e.key === 'Backspace') {
      e.preventDefault()
      onDeleteToken(t.id)
    } else if (e.key === 'Escape') {
      onSelect(null)
    } else if (e.key === 'Enter') {
      onOpenToken(t)
    }
  }

  // Real lines (not a tiled <pattern>) so fractional square sizes stay exact
  // and the stroke isn't half-clipped at tile edges.
  const lines = useMemo(() => gridPath(grid, width, height), [grid, width, height])
  // Draw selected + dragged tokens last so they sit on top.
  const ordered = [...tokens].sort(
    (a, b) => Number(a.id === selectedId || a.id === dragPos?.id) - Number(b.id === selectedId || b.id === dragPos?.id),
  )
  // Name labels (T-187): a label that would collide with a neighbor's is cut to
  // its token's footprint; the selected or dragged token keeps its full name.
  const labelGap = Math.max(2, 2.5 / transform.k)
  const nameFont = Math.max(grid.cellPx * 0.26, 11 / transform.k)
  const nameText = useMemo(() => {
    const boxes: LabelBox[] = tokens
      .filter((t) => t.label.trim())
      .map((t) => {
        const c = tokenCenter(grid, t)
        const r = tokenRadius(grid, t)
        const cc = combat?.[t.id]
        const bar = cc && cc.hp != null && cc.maxHp != null && cc.maxHp > 0 ? hpBarHeight(r) + labelGap : 0
        return { id: t.id, cx: c.x, top: c.y + r + labelGap + bar, footprint: t.size * grid.cellPx, label: t.label.trim() }
      })
    const full = new Set([selectedId, dragPos?.id].filter((x): x is string => !!x))
    return fitLabels(boxes, nameFont, labelGap, full)
  }, [tokens, grid, combat, nameFont, labelGap, selectedId, dragPos?.id])
  // Revealed cells for the fog mask, with the in-progress stroke applied live.
  const fogRevealed = useMemo(() => {
    if (!fog?.enabled) return null
    const s = new Set(fog.revealed)
    if (fogStroke) for (const k of fogStroke.cells) fogStroke.reveal ? s.add(k) : s.delete(k)
    return s
  }, [fog, fogStroke])
  // Newly revealed cells fade in (T-250): a passing veil over them that thins to nothing.
  const [fresh, setFresh] = useState<{ id: number; cells: string[] }[]>([])
  const fogWas = useRef<{ key: string; set: Set<string> | null }>({ key: motionKey, set: fogRevealed })
  const freshId = useRef(0)
  useLayoutEffect(() => {
    const was = fogWas.current
    fogWas.current = { key: motionKey, set: fogRevealed }
    if (still || was.key !== motionKey || !was.set || !fogRevealed) {
      setFresh((f) => (f.length ? [] : f))
      return
    }
    const cells = [...fogRevealed].filter((k) => !was.set!.has(k))
    if (!cells.length) return
    const id = ++freshId.current
    setFresh((f) => [...f, { id, cells }])
    window.setTimeout(() => setFresh((f) => f.filter((b) => b.id !== id)), FADE_MS)
  }, [fogRevealed, motionKey, still])
  // DM (editable) sees a dim veil over covered cells; players see it opaque.
  const fogOpaque = !editable

  // The token whose floating card is showing: the selection, unless a board tool
  // is active or that token is mid-drag/resize (then the card would fight the
  // interaction). Positioned in screen px below.
  const panelToken =
    renderTokenPanel && selectedId && !aligning && !fogTool && !drawTool && !templateTool && !measureTool && dragPos?.id !== selectedId && resizing?.id !== selectedId
      ? tokens.find((t) => t.id === selectedId) ?? null
      : null
  const panelContent = panelToken ? renderTokenPanel!(panelToken) : null
  let panelPos: { left: number; top: number; below: boolean } | null = null
  let panelAnchor: { left: number; topY: number; bottomY: number } | null = null
  if (panelToken && panelContent) {
    const c = tokenCenter(grid, panelToken)
    const r = (panelToken.size * grid.cellPx) / 2 - Math.max(1.5, grid.cellPx * 0.05)
    const topY = transform.ty + (c.y - r) * transform.k
    const bottomY = transform.ty + (c.y + r) * transform.k
    const below = topY < 168 // too little room above the token → drop the card below it
    const viewW = wrapRef.current?.clientWidth ?? 0
    const rawLeft = transform.tx + c.x * transform.k
    // Keep the (center-anchored) card from spilling past the board's edges.
    const left = viewW > 300 ? Math.max(140, Math.min(viewW - 140, rawLeft)) : rawLeft
    panelPos = { left, top: below ? bottomY : topY, below }
    panelAnchor = { left, topY, bottomY }
  }

  // Keep the card fully in view (T-136 follow-up): shift it sideways to stay inside the visible
  // board, flip it above or below the token to whichever side has room, and cap its height (it
  // scrolls) when neither side fits it. Re-measured whenever the card's own size changes, such
  // as when the condition chips open.
  const panelRef = useRef<HTMLDivElement>(null)
  const [cardFit, setCardFit] = useState<{ dx: number; dy: number; below: boolean | null; maxH: number | null; maxW: number | null }>({ dx: 0, dy: 0, below: null, maxH: null, maxW: null })
  const anchorKey = panelAnchor ? `${panelAnchor.left}|${panelAnchor.topY}|${panelAnchor.bottomY}` : ''
  useLayoutEffect(() => {
    const el = panelRef.current
    const parent = el?.offsetParent as HTMLElement | null
    if (!el || !parent || !panelAnchor) {
      setCardFit((f) => (f.dx === 0 && f.dy === 0 && f.below === null && f.maxH === null && f.maxW === null ? f : { dx: 0, dy: 0, below: null, maxH: null, maxW: null }))
      return
    }
    const anchor = panelAnchor
    const measure = () => {
      const pr = parent.getBoundingClientRect()
      const M = 8
      const GAP = 14
      // The visible part of the board: its box cut down to the window.
      const visL = Math.max(0, -pr.left) + M
      const visR = Math.min(parent.clientWidth, window.innerWidth - pr.left) - M
      const visT = Math.max(0, -pr.top) + M
      const visB = Math.min(parent.clientHeight, window.innerHeight - pr.top) - M
      const maxW = Math.max(120, visR - visL)
      const w = Math.min(el.offsetWidth, maxW)
      const h = el.scrollHeight + 2
      const half = w / 2
      const left = Math.max(visL + half, Math.min(visR - half, anchor.left))
      const above = anchor.topY - GAP - visT
      const below = visB - (anchor.bottomY + GAP)
      const useBelow = h <= above ? false : h <= below ? true : below > above
      const room = Math.min(visB - visT, Math.max(96, useBelow ? below : above))
      const hh = h > room ? room : h
      // Where the card's top edge would sit, then pulled back into the visible board, so a token
      // that is itself off screen still gets a card you can see.
      const wanted = useBelow ? anchor.bottomY + GAP : anchor.topY - GAP - hh
      const top = Math.max(visT, Math.min(visB - hh, wanted))
      const next = { dx: left - anchor.left, dy: top - wanted, below: useBelow, maxH: h > room ? room : null, maxW }
      setCardFit((f) => (f.dx === next.dx && f.dy === next.dy && f.below === next.below && f.maxH === next.maxH && f.maxW === next.maxW ? f : next))
    }
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    window.addEventListener('resize', measure)
    return () => {
      ro.disconnect()
      window.removeEventListener('resize', measure)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [anchorKey, !!panelContent])

  return (
    <div className="tabletop">
      <div
        ref={wrapRef}
        className={`tabletop-view${aligning ? ' aligning' : ''}${fogTool ? ' fogging' : ''}${drawTool || measureTool || templateTool || wallTool ? ' crosshair' : ''}${pings?.enabled ? ' pingable' : ''}`}
        tabIndex={0}
        onPointerDownCapture={onViewPointerDownCapture}
        onPointerDown={onBgPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerCancel}
        onPointerLeave={() => { setFogHover(null); onBoardHover?.(null) }}
        onContextMenu={wallTool ? (e) => { e.preventDefault(); onBoardContext?.() } : undefined}
        onKeyDown={onKeyDown}
        aria-label="Battle map board"
      >
        <svg width="100%" height="100%">
          <g transform={`translate(${transform.tx} ${transform.ty}) scale(${transform.k})`}>
            <rect x={0} y={0} width={width} height={height} className="tabletop-board" />
            {mapUrl && <image href={mapUrl} x={0} y={0} width={width} height={height} preserveAspectRatio="none" />}
            {(grid.show || aligning) && (
              <path
                d={lines}
                fill="none"
                stroke={grid.color}
                strokeOpacity={grid.opacity ?? 0.55}
                strokeWidth={1}
                vectorEffect="non-scaling-stroke"
                pointerEvents="none"
              />
            )}

            {/* The stroke in progress previews exactly as it will be saved. */}
            {(() => {
              const draft = stroke && drawTool && drawTool.tool !== 'erase' ? makeDrawing('draft', drawTool.tool, stroke, drawTool, grid) : null
              const shown = (drawings ?? []).filter((d) => !erased?.has(d.id))
              return <DrawingLayer grid={grid} drawings={draft ? [...shown, draft] : shown} />
            })()}

            {overlays}

            {/* Area templates (spell areas, cones, lines). Drawn over the grid
                and under the tokens: the covered squares are tinted and the
                shape outlined in the template's color. */}
            {templates?.map((raw) => {
              const tpl = tplLive(raw)
              const geom = templateGeom(grid, tpl)
              const cells = templateCells(grid, width, height, tpl)
              const editable = !toolBusy && !!canEditTemplate?.(raw)
              const picked = editable && selTpl === raw.id
              return (
                <g key={tpl.id} className={`tabletop-template${picked ? ' picked' : ''}`} data-template-id={tpl.id} pointerEvents="none" style={{ color: tpl.color }}>
                  {cells.map((k) => {
                    const [c, r] = k.split(',').map(Number)
                    const p = cellToPx(grid, c, r)
                    return <rect key={k} x={p.x} y={p.y} width={grid.cellPx} height={grid.cellPx} className="tabletop-template-cell" />
                  })}
                  {geom.kind === 'circle' ? (
                    <circle cx={geom.cx} cy={geom.cy} r={geom.r} className="tabletop-template-shape" />
                  ) : (
                    <polygon points={geom.points.map((pt) => pt.join(',')).join(' ')} className="tabletop-template-shape" />
                  )}
                  {editable && (
                    // An invisible copy of the shape that takes the press, so only
                    // templates this viewer may change swallow a tap or drag.
                    geom.kind === 'circle' ? (
                      <circle cx={geom.cx} cy={geom.cy} r={geom.r} className="tabletop-template-hit" data-testid="template-hit" pointerEvents="all" onPointerDown={(e) => onTemplatePointerDown(e, raw)} />
                    ) : (
                      <polygon points={geom.points.map((pt) => pt.join(',')).join(' ')} className="tabletop-template-hit" data-testid="template-hit" pointerEvents="all" onPointerDown={(e) => onTemplatePointerDown(e, raw)} />
                    )
                  )}
                  {picked && templateRotates(tpl) && (() => {
                    const h = templateHandlePx(grid, tpl)
                    return (
                      <g className="tabletop-template-handle" data-testid="template-rotate-handle" transform={`translate(${h.x} ${h.y})`} pointerEvents="all" onPointerDown={(e) => onTemplateHandlePointerDown(e, raw)}>
                        <title>Drag to rotate</title>
                        <circle r={16 / transform.k} className="tabletop-template-handle-hit" />
                        <circle r={9 / transform.k} />
                      </g>
                    )
                  })()}
                  {tpl.label && (
                    <text x={grid.offsetX + tpl.col * grid.cellPx} y={grid.offsetY + tpl.row * grid.cellPx} className="tabletop-template-label" textAnchor="middle" dominantBaseline="central">
                      {tpl.label}
                    </text>
                  )}
                </g>
              )
            })}

            {/* Live preview of the template being placed. */}
            {templateTool && templateAim && (() => {
              const dir = templateTool.shape === 'circle' ? undefined : Math.atan2(templateAim.ay - (grid.offsetY + templateAim.row * grid.cellPx), templateAim.ax - (grid.offsetX + templateAim.col * grid.cellPx))
              const ghost: SceneTemplate = { id: 'ghost', shape: templateTool.shape, col: templateAim.col, row: templateAim.row, sizeFt: templateTool.sizeFt, dir, color: templateTool.color, widthFt: templateTool.widthFt }
              const geom = templateGeom(grid, ghost)
              return (
                <g className="tabletop-template ghost" pointerEvents="none" style={{ color: templateTool.color }}>
                  {geom.kind === 'circle' ? (
                    <circle cx={geom.cx} cy={geom.cy} r={geom.r} className="tabletop-template-shape" />
                  ) : (
                    <polygon points={geom.points.map((pt) => pt.join(',')).join(' ')} className="tabletop-template-shape" />
                  )}
                </g>
              )
            })()}

            {/* Fog of war: a veil over every cell that isn't revealed. The mask
                is white (veil shows) everywhere except revealed cells, which are
                black (veil hidden). Drawn under the tokens. */}
            {fog?.enabled && fogRevealed && (
              <>
                <mask id={`fog-${maskId}`} maskUnits="userSpaceOnUse" x={0} y={0} width={width} height={height}>
                  <rect x={0} y={0} width={width} height={height} fill="#fff" />
                  {[...fogRevealed].map((k) => {
                    const [c, r] = k.split(',').map(Number)
                    const p = cellToPx(grid, c, r)
                    return <rect key={k} x={p.x} y={p.y} width={grid.cellPx} height={grid.cellPx} fill="#000" />
                  })}
                </mask>
                <rect
                  x={0}
                  y={0}
                  width={width}
                  height={height}
                  className={fogOpaque ? 'tabletop-fog-opaque' : 'tabletop-fog-dim'}
                  mask={`url(#fog-${maskId})`}
                  pointerEvents="none"
                />
                {fresh.map((b) => (
                  <g key={b.id} className="bm-fog-fresh" data-testid="fog-fresh" pointerEvents="none">
                    {b.cells.filter((k) => fogRevealed.has(k)).map((k) => {
                      const [c, r] = k.split(',').map(Number)
                      const p = cellToPx(grid, c, r)
                      return <rect key={k} x={p.x} y={p.y} width={grid.cellPx} height={grid.cellPx} className={fogOpaque ? 'tabletop-fog-opaque' : 'tabletop-fog-dim'} />
                    })}
                  </g>
                ))}
              </>
            )}

            {/* Brush-size preview: outline the cells the next stroke will touch. */}
            {fogTool && fogHover && !fogStroke && (
              <rect
                {...cellToPx(grid, fogHover.col - brushRadius, fogHover.row - brushRadius)}
                width={(2 * brushRadius + 1) * grid.cellPx}
                height={(2 * brushRadius + 1) * grid.cellPx}
                className="tabletop-fog-brush"
                pointerEvents="none"
              />
            )}

            {ordered.map((raw) => {
              const t = resizing?.id === raw.id ? { ...raw, size: resizing.size } : raw
              // Your own drag, else another user's live drag of this token (T-181): the DM
              // may drag any token, a player only one they control.
              const remote = pings?.drags.find((g) => g.id === t.id && (g.d || g.k === t.controlledBy))
              const live = dragPos?.id === t.id ? dragPos : remote ?? null
              // While dragging, the token snaps magnetically to the center of the
              // nearest open cell (footprint-aware) rather than free-floating under
              // the cursor; snapPx also frames that square (the ghost outline below).
              const rawSnap = live ? snapCenterToCell(grid, live.x, live.y, t.size) : null
              const snap = rawSnap ? nearestFreeCell(tokens, t.id, rawSnap.col, rawSnap.row, t.size) : null
              const snapPx = snap ? cellToPx(grid, snap.col, snap.row) : null
              const halfPx = (t.size * grid.cellPx) / 2
              const c = snapPx ? { x: snapPx.x + halfPx, y: snapPx.y + halfPx } : tokenCenter(grid, t)
              const r = tokenRadius(grid, t)
              const portrait = t.imageId ? portraits[t.imageId] : undefined
              const sel = t.id === selectedId
              const own = ownIds?.has(t.id) ?? false
              const cc = combat?.[t.id]
              // The top-priority active condition renders as a half-token cover
              // art; the rest stay as pips (and are filtered out of the arc).
              const coverName = cc?.conditions?.length ? coverCondition(cc.conditions) : undefined
              const coverArt = coverName ? conditionArt(coverName) : undefined
              // Below the token: HP bar, then name, so the bar never covers the
              // name. Damage taken sits inside the token's top (T-187), so it
              // can't run into a neighbor's name. Conditions arc the top edge.
              const hpTracked = !!cc && cc.hp != null && cc.maxHp != null && cc.maxHp > 0
              const showDmg = !!cc && !hpTracked && (cc.damageTaken ?? 0) > 0
              const barH = hpBarHeight(r)
              const statTop = r + labelGap
              const nameTop = r + labelGap + (hpTracked ? barH + labelGap : 0)
              // Damage font: big enough to read when zoomed out (10 px on screen),
              // otherwise scaled to the token. Its pill's center sits in the top
              // part of the token, moved down only as far as it needs to stay in.
              const dmgFont = Math.max(r * 0.5, 10 / transform.k)
              const dmgY = Math.max(-r * 0.52, -r + dmgFont * 0.8)
              const nameShown = nameText.get(t.id) ?? t.label
              return (
                <g key={`${motionKey}:${t.id}`}>
                  {resizing?.id === t.id && (
                    <rect
                      {...cellToPx(grid, t.col, t.row)}
                      width={t.size * grid.cellPx}
                      height={t.size * grid.cellPx}
                      className="tabletop-snap"
                      pointerEvents="none"
                    />
                  )}
                  {snapPx && (
                    <rect
                      x={snapPx.x}
                      y={snapPx.y}
                      width={t.size * grid.cellPx}
                      height={t.size * grid.cellPx}
                      className="tabletop-snap"
                      pointerEvents="none"
                    />
                  )}
                  <g
                    // A CSS transform so a move can glide (T-250). This device's own drag, a
                    // resize and grid alignment stay instant.
                    style={{
                      transform: `translate(${c.x}px, ${c.y}px)`,
                      transition: still || aligning || dragPos?.id === t.id || resizing?.id === t.id ? undefined : `transform ${GLIDE_MS}ms ease-out`,
                    }}
                    className={`tabletop-token${sel ? ' selected' : ''}${t.hidden ? ' hidden-token' : ''}${movable(t) ? '' : ' fixed'}${own ? ' own' : ''}`}
                    onPointerDown={(e) => onTokenPointerDown(e, t)}
                    onDoubleClick={(e) => {
                      e.stopPropagation()
                      onOpenToken(t)
                    }}
                  >
                    <title>{t.label}{t.hidden ? ' (hidden from players)' : ''}</title>
                    {/* Object tokens (crates, boats, doors) can be squares; NPCs
                        and creatures stay circles. The footprint is the same box
                        either way, so size/snap/overlays are unaffected. */}
                    {(() => {
                      const square = t.shape === 'square'
                      const iconId = tokenGlyphId(t)
                      const glyph = iconId ? iconPaths?.[iconId]?.d : undefined
                      const rx = Math.max(1.5, r * 0.14)
                      const clip = square
                        ? <rect x={-r} y={-r} width={r * 2} height={r * 2} rx={rx} />
                        : <circle r={r} />
                      const fill = square
                        ? <rect x={-r} y={-r} width={r * 2} height={r * 2} rx={rx} fill={t.color} />
                        : <circle r={r} fill={t.color} />
                      const outline = square
                        ? <rect x={-r} y={-r} width={r * 2} height={r * 2} rx={rx} fill="none" stroke={sel ? '#fff' : t.color} strokeWidth={tokenRingWidth(r)} />
                        : <circle r={r} fill="none" stroke={sel ? '#fff' : t.color} strokeWidth={tokenRingWidth(r)} />
                      return (
                        <>
                          <clipPath id={`tt-clip-${t.id}`}>{clip}</clipPath>
                          {fill}
                          {portrait ? (
                            <image
                              href={portrait}
                              x={-r}
                              y={-r}
                              width={r * 2}
                              height={r * 2}
                              clipPath={`url(#tt-clip-${t.id})`}
                              preserveAspectRatio="xMidYMid slice"
                            />
                          ) : glyph ? (
                            <path
                              className="tabletop-glyph"
                              d={glyph}
                              fill="#fff"
                              transform={`translate(${-r * 0.62} ${-r * 0.62}) scale(${(r * 1.24) / 512})`}
                              pointerEvents="none"
                            />
                          ) : t.icon && !iconId ? (
                            <text className="tabletop-emoji" textAnchor="middle" dominantBaseline="central" fontSize={r * 1.1} pointerEvents="none">
                              {t.icon}
                            </text>
                          ) : iconId ? null : (
                            <text className="tabletop-initials" textAnchor="middle" dominantBaseline="central" fontSize={r * 0.8}>
                              {initials(t.label)}
                            </text>
                          )}
                          {outline}
                        </>
                      )
                    })()}

                    {/* Condition cover art for the top-priority condition: a
                        half-disc over the token's bottom half, flat edge on the
                        center line. Drawn here so the HP bar / name below render
                        on top of its slight overhang and stay readable. */}
                    {coverArt && (
                      <image
                        href={coverArt}
                        {...coverBox(r, Math.max(2, r * 0.12))}
                        preserveAspectRatio="xMidYMid meet"
                        pointerEvents="none"
                        className="tabletop-cond-cover"
                      />
                    )}

                    {/* Active-turn ring, then the HP bar / damage number, then the
                        name below it — the stat never overlaps the name. */}
                    {showGroups && t.groupId && (
                      <circle r={r + Math.max(2, r * 0.1)} className="tabletop-group-ring" pointerEvents="none" />
                    )}
                    {cc?.active && (
                      <>
                        <circle r={r + Math.max(4, r * 0.2)} className="tabletop-combat-active" pointerEvents="none" />
                        <circle r={r + Math.max(4, r * 0.2)} className="tabletop-turn-halo" pointerEvents="none" />
                      </>
                    )}
                    {hpTracked && (() => {
                      const frac = Math.max(0, Math.min(1, (cc!.hp as number) / (cc!.maxHp as number)))
                      const bw = r * 1.7
                      const cls = frac > 0.5 ? 'hp-hi' : frac > 0.25 ? 'hp-mid' : 'hp-lo'
                      return (
                        <g pointerEvents="none">
                          <rect x={-bw / 2} y={statTop} width={bw} height={barH} rx={barH / 2} className="tabletop-hp-bg" />
                          <rect x={-bw / 2} y={statTop} width={bw * frac} height={barH} rx={barH / 2} className={`tabletop-hp-fill ${cls}`} />
                        </g>
                      )
                    })()}
                    {showDmg && (() => {
                      const text = `−${cc!.damageTaken}`
                      const w = labelWidth(text, dmgFont)
                      const h = dmgFont * 1.25
                      return (
                        <g pointerEvents="none">
                          <rect className="tabletop-dmg-bg" x={-w / 2} y={dmgY - h / 2} width={w} height={h} rx={h / 2} />
                          <text className="tabletop-dmg" y={dmgY} textAnchor="middle" dominantBaseline="central" fontSize={dmgFont}>
                            {text}
                          </text>
                        </g>
                      )
                    })()}
                    {nameShown.trim() && <LabelPill text={nameShown} y={nameTop} fontSize={nameFont} color={t.color} className="tabletop-name-bg" />}
                    <text
                      className="tabletop-label"
                      y={nameTop}
                      textAnchor="middle"
                      dominantBaseline="hanging"
                      fontSize={nameFont}
                    >
                      {nameShown}
                    </text>
                    {own && <circle r={r + Math.max(3, r * 0.14)} className="tabletop-own-ring" />}

                    {/* Conditions: colored status pips arced around the token's top
                        edge (Owlbear-style), full names on hover. Clear of the name. */}
                    {cc?.conditions && cc.conditions.length > 0 && (() => {
                      // The cover condition isn't also shown as a pip.
                      const pipConds = cc.conditions.filter((c) => c !== coverName)
                      if (pipConds.length === 0) return null
                      const shown = pipConds.slice(0, 5)
                      const extra = pipConds.length - shown.length
                      const items = [...shown, ...(extra > 0 ? ['+'] : [])]
                      const pr = Math.max(r * 0.26, 6 / transform.k)
                      const ringR = r - pr * 0.2
                      const step = Math.min(Math.PI / 3.2, (pr * 2.15) / ringR)
                      const a0 = -Math.PI / 2 - ((items.length - 1) * step) / 2
                      return (
                        <g pointerEvents="none">
                          <title>{cc.conditions.join(', ')}</title>
                          {items.map((name, i) => {
                            const a = a0 + i * step
                            const x = ringR * Math.cos(a)
                            const y = ringR * Math.sin(a)
                            const isMore = name === '+'
                            const meta = isMore ? null : conditionMeta(name)
                            return (
                              <g key={isMore ? 'more' : name} transform={`translate(${x} ${y})`}>
                                <circle r={pr} fill={meta ? meta.color : undefined} className={`tabletop-cond-pip${isMore ? ' more' : ''}`} />
                                {isMore ? (
                                  <text className="tabletop-cond-code" textAnchor="middle" dominantBaseline="central" fontSize={pr * 1.02}>+{extra}</text>
                                ) : (
                                  <g className="tabletop-cond-glyph" transform={`scale(${pr / 10.5})`}>{conditionIcon(name)}</g>
                                )}
                              </g>
                            )
                          })}
                        </g>
                      )
                    })()}

                    {sel && !live && editable && (
                      <g
                        className="tabletop-resize"
                        transform={`translate(${r * 0.72} ${r * 0.72})`}
                        onPointerDown={(e) => onHandlePointerDown(e, raw)}
                      >
                        <title>Drag to resize ({t.size}×{t.size})</title>
                        <circle r={9 / transform.k} />
                        <path
                          d={`M ${-3.5 / transform.k} ${3.5 / transform.k} L ${3.5 / transform.k} ${-3.5 / transform.k}`}
                          strokeWidth={1.6 / transform.k}
                        />
                      </g>
                    )}
                  </g>
                </g>
              )
            })}

            {box && (
              <rect
                x={Math.min(box.x1, box.x2)}
                y={Math.min(box.y1, box.y2)}
                width={Math.abs(box.x2 - box.x1)}
                height={Math.abs(box.y2 - box.y1)}
                className="tabletop-alignbox"
                pointerEvents="none"
              />
            )}

            {/* Ruler: a live line with the distance in feet, drawn over everything.
                Both ends snap to the center of the square they're over, so it
                measures square-to-square (matching how tokens occupy cells). */}
            {measure && (() => {
              const s = pxToCell(grid, measure.x1, measure.y1)
              const e = pxToCell(grid, measure.x2, measure.y2)
              const a = cellCenterPx(grid, s.col, s.row)
              const b = cellCenterPx(grid, e.col, e.row)
              return (
                <g className="tabletop-ruler" pointerEvents="none">
                  <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} vectorEffect="non-scaling-stroke" />
                  <circle cx={a.x} cy={a.y} r={4 / transform.k} />
                  <circle cx={b.x} cy={b.y} r={4 / transform.k} />
                  <g transform={`translate(${b.x} ${b.y})`}>
                    <text className="tabletop-ruler-label" x={10 / transform.k} y={-10 / transform.k} fontSize={14 / transform.k}>
                      {measureFeet(grid, a.x, a.y, b.x, b.y)} ft
                    </text>
                  </g>
                </g>
              )
            })()}
            {pings && (
              <PingLayer
                pings={pings}
                scale={transform.k}
                view={{ tx: transform.tx, ty: transform.ty, w: wrapRef.current?.clientWidth ?? 0, h: wrapRef.current?.clientHeight ?? 0 }}
              />
            )}
          </g>
        </svg>
        {pings && (
          <span className="sr-only" role="status" aria-live="polite">
            {pings.announce}
          </span>
        )}
        {aligning && (
          <div className="tabletop-hint">Zoom in, then drag a box around one or more whole squares, edge to edge on the map's lines.</div>
        )}
      </div>
      {panelPos && (
        // Outside .tabletop-view (a sibling, like the zoom buttons) so the card's
        // own clicks and wheel never reach the board's pan/zoom/deselect handlers,
        // and it isn't clipped by the board's overflow:hidden.
        <div
          ref={panelRef}
          className={`tabletop-token-panel${(cardFit.below ?? panelPos.below) ? ' below' : ''}`}
          data-testid="token-panel"
          style={{
            left: panelPos.left + cardFit.dx,
            top: ((cardFit.below ?? panelPos.below) ? panelAnchor!.bottomY : panelAnchor!.topY) + cardFit.dy,
            maxHeight: cardFit.maxH ?? undefined,
            maxWidth: cardFit.maxW ?? undefined,
            overflowY: cardFit.maxH ? 'auto' : undefined,
            ['--arrow-x' as string]: `${50 - (cardFit.dx / Math.max(1, cardFit.maxW ?? 280)) * 100}%`,
          }}
        >
          {panelContent}
        </div>
      )}
      {(() => {
        const sel = selTpl ? templates?.find((t) => t.id === selTpl) : undefined
        if (!sel || toolBusy || !canEditTemplate?.(sel)) return null
        return (
          <div className="tabletop-tpl-bar" data-testid="template-bar" role="toolbar" aria-label="Selected area">
            <span className="tabletop-tpl-name">{sel.label ?? (sel.shape[0].toUpperCase() + sel.shape.slice(1))}</span>
            {templateRotates(sel) && (
              <>
                <button className="btn ghost small" data-testid="template-rotate-left" onClick={() => onChangeTemplate?.(sel.id, rotateTemplateBy(grid, sel, -15))} title="Rotate 15° left ([)" aria-label="Rotate 15 degrees left">⟲ Left</button>
                <button className="btn ghost small" data-testid="template-rotate-right" onClick={() => onChangeTemplate?.(sel.id, rotateTemplateBy(grid, sel, 15))} title="Rotate 15° right (])" aria-label="Rotate 15 degrees right">⟳ Right</button>
              </>
            )}
            {onRemoveTemplate && (
              <button className="btn ghost small danger" data-testid="template-remove" onClick={() => { onRemoveTemplate(sel.id); setSelTpl(null) }} title="Remove this area (Delete)" aria-label="Remove this area">Remove</button>
            )}
            <button className="btn ghost small" onClick={() => setSelTpl(null)} title="Done (Esc)" aria-label="Done moving this area">✓ Done</button>
          </div>
        )
      })()}
      <div className="tabletop-zoom">
        <button className="btn ghost small" onClick={() => zoomBy(1.2)} title="Zoom in">＋</button>
        <button className="btn ghost small" onClick={() => zoomBy(0.833)} title="Zoom out">－</button>
        <button className="btn ghost small" onClick={fit} title="Fit the whole map">Fit</button>
        {pings && <PingControls pings={pings} />}
      </div>
    </div>
  )
}
