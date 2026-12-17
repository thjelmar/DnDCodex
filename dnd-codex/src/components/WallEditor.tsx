import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import type { SceneGrid } from '../db/types'
import { parseDd2vtt, describeDd2vtt, dd2vttSizeCheck, DD2VTT_TOO_BIG_MESSAGE, type Dd2vttMap } from '../lib/dd2vtt'
import {
  addDoor, addRun, deletePiece, emptyHistory, findGaps, joinGap, joinNearby, movePieceEnd, nearestOnPieces, pieceType,
  pushHistory, redoHistory, setDoorLocked, setPieceType, snapPoint, splitWall, undoHistory,
  type History, type PieceType, type Pt, type WallData,
} from '../lib/wallEdit'
import { Icon } from './Icon'

// The DM's wall and door editor (T-247). `useWallEditor` holds the editing state and returns the
// SVG layer for the board, the tool bar, and the callbacks the board calls. Walls are stored in
// grid cells, so everything here converts board pixels to cells once, at the edge.

export type WallTool = 'select' | 'wall' | 'door' | 'split'

/** A 44px screen target around a line or a point, whatever the zoom. */
const HIT_PX = 44
const SELECT = '#38bdf8'
const TEXT_INPUTS = new Set(['text', 'search', 'number', 'email', 'url', 'tel', 'password', 'date', 'time', 'datetime-local', 'month', 'week'])
function isTextField(t: HTMLElement) {
  return t.tagName === 'TEXTAREA' || (t.tagName === 'INPUT' && TEXT_INPUTS.has((t as HTMLInputElement).type))
}
const GAP = '#facc15'
const DRAFT = '#ffffff'

interface Options {
  grid: SceneGrid
  data: WallData
  /** Store a new set of walls, doors and lights. The caller marks the scene as changed. */
  commit: (next: WallData) => void
  active: boolean
  /** The map's size in squares, to warn when an import is a different size. */
  mapCells?: { cols: number; rows: number }
  onDone: () => void
}

export function useWallEditor({ grid, data, commit, active, mapCells, onDone }: Options) {
  const [tool, setToolState] = useState<WallTool>('select')
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [draft, setDraft] = useState<Pt[]>([])
  const [doorStart, setDoorStart] = useState<Pt | null>(null)
  const [hover, setHover] = useState<Pt | null>(null)
  const [free, setFree] = useState(false)
  const [drag, setDrag] = useState<{ id: string; end: 'a' | 'b'; at: Pt } | null>(null)
  const [, bump] = useState(0)
  const hist = useRef<History<WallData>>(emptyHistory())
  const dataRef = useRef(data)
  dataRef.current = data
  const layerRef = useRef<SVGGElement>(null)

  // A new edit session starts with a clean undo list.
  useEffect(() => {
    if (!active) {
      hist.current = emptyHistory()
      setSelectedId(null)
      setDraft([])
      setDoorStart(null)
      setHover(null)
      setToolState('select')
    }
  }, [active])

  // The selection goes away if its piece does (after an undo, for example).
  useEffect(() => {
    if (selectedId && pieceType(data, selectedId) === null) setSelectedId(null)
  }, [data, selectedId])

  const edit = useCallback(
    (next: WallData) => {
      hist.current = pushHistory(hist.current, dataRef.current)
      commit(next)
      bump((n) => n + 1)
    },
    [commit],
  )

  const finishRun = useCallback(
    (points: Pt[] = draft) => {
      if (points.length >= 2) edit({ ...dataRef.current, walls: addRun(dataRef.current.walls, points) })
      setDraft([])
      setHover(null)
    },
    [draft, edit],
  )

  const setTool = (t: WallTool) => {
    finishRun()
    setDoorStart(null)
    setToolState(t)
  }

  const undo = useCallback(() => {
    // An unfinished run loses its last point first.
    if (draft.length) {
      setDraft((d) => d.slice(0, -1))
      return
    }
    if (doorStart) {
      setDoorStart(null)
      return
    }
    const r = undoHistory(hist.current, dataRef.current)
    if (!r) return
    hist.current = r.history
    commit(r.value)
    bump((n) => n + 1)
  }, [draft.length, doorStart, commit])

  const redo = useCallback(() => {
    const r = redoHistory(hist.current, dataRef.current)
    if (!r) return
    hist.current = r.history
    commit(r.value)
    bump((n) => n + 1)
  }, [commit])

  const removeSelected = useCallback(() => {
    if (!selectedId) return
    edit(deletePiece(dataRef.current, selectedId))
    setSelectedId(null)
  }, [selectedId, edit])

  // Keys: undo, redo, delete, finish. Ignored while typing in a field.
  useEffect(() => {
    if (!active) return
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null
      // Only fields that take typed text keep their own undo; a checkbox or button doesn't.
      if (t && (isTextField(t) || t.tagName === 'SELECT' || t.isContentEditable)) return
      const mod = e.ctrlKey || e.metaKey
      const k = e.key.toLowerCase()
      if (mod && k === 'z') {
        e.preventDefault()
        if (e.shiftKey) redo()
        else undo()
      } else if (mod && k === 'y') {
        e.preventDefault()
        redo()
      } else if (e.key === 'Delete' || e.key === 'Backspace') {
        if (selectedId) {
          e.preventDefault()
          removeSelected()
        }
      } else if (e.key === 'Escape') {
        if (draft.length >= 2) finishRun()
        else if (draft.length || doorStart) {
          setDraft([])
          setDoorStart(null)
        } else if (selectedId) setSelectedId(null)
        else if (tool !== 'select') setToolState('select')
      } else if (e.key === 'Enter' && draft.length >= 2) {
        finishRun()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [active, undo, redo, removeSelected, finishRun, draft, doorStart, selectedId, tool])

  // Board pixels (what the board hands us) to grid cells.
  const toCell = useCallback(
    (x: number, y: number): Pt => [(x - grid.offsetX) / grid.cellPx, (y - grid.offsetY) / grid.cellPx],
    [grid.offsetX, grid.offsetY, grid.cellPx],
  )
  const snap = (p: Pt, alt: boolean) => snapPoint(p, [...data.walls, ...data.wallDoors], { free: free || alt })

  /** A tap on empty board. */
  const onBoardTap = (board: { x: number; y: number }, mods: { alt: boolean }) => {
    if (!active) return
    const raw = toCell(board.x, board.y)
    if (tool === 'select') {
      setSelectedId(null)
    } else if (tool === 'wall') {
      const p = snap(raw, mods.alt)
      const last = draft[draft.length - 1]
      // Tapping the last point again is the double tap that ends the run.
      if (last && Math.hypot(last[0] - p[0], last[1] - p[1]) < 0.001) finishRun()
      else setDraft((d) => [...d, p])
    } else if (tool === 'door') {
      const near = mods.alt || free ? null : nearestOnPieces(raw, data.walls, data.wallDoors, 0.4)
      const p = near ? near.point : snap(raw, mods.alt)
      if (!doorStart) {
        setDoorStart(p)
      } else {
        const doors = addDoor(data.wallDoors, doorStart, p)
        if (doors !== data.wallDoors) {
          edit({ ...data, wallDoors: doors })
          setSelectedId(doors[doors.length - 1].id)
        }
        setDoorStart(null)
        setHover(null)
      }
    } else if (tool === 'split') {
      const hit = nearestOnPieces(raw, data.walls, [], 0.5)
      if (hit) {
        const next = splitWall(data.walls, hit.id, hit.point)
        if (next !== data.walls) edit({ ...data, walls: next })
      }
    }
  }

  /** A right-click: end the wall run, or drop a half-placed door. Nothing else changes. */
  const onBoardContext = () => {
    if (!active) return
    if (draft.length) finishRun()
    if (doorStart) { setDoorStart(null); setHover(null) }
  }

  const onBoardHover = (board: { x: number; y: number } | null) => {
    if (!active || (tool !== 'wall' && tool !== 'door')) return
    setHover(board ? snap(toCell(board.x, board.y), false) : null)
  }

  // Dragging an end handle of the selected piece.
  const pointToCell = (clientX: number, clientY: number): Pt | null => {
    const g = layerRef.current
    const m = g?.getScreenCTM()
    if (!g || !m) return null
    const p = new DOMPoint(clientX, clientY).matrixTransform(m.inverse())
    return toCell(p.x, p.y)
  }
  useEffect(() => {
    if (!drag) return
    const move = (e: PointerEvent) => {
      const c = pointToCell(e.clientX, e.clientY)
      if (!c) return
      const others = [...dataRef.current.walls, ...dataRef.current.wallDoors].filter((w) => w.id !== drag.id)
      setDrag((d) => (d ? { ...d, at: snapPoint(c, others, { free: free || e.altKey }) } : d))
    }
    const up = () => {
      setDrag(null)
      const d = dataRef.current
      const next: WallData = {
        ...d,
        walls: movePieceEnd(d.walls, drag.id, drag.end, drag.at, true),
        wallDoors: movePieceEnd(d.wallDoors, drag.id, drag.end, drag.at, true),
      }
      edit(next)
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up, { once: true })
    return () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [drag?.id, drag?.end, drag?.at[0], drag?.at[1], free])

  // What the board shows: the data with the dragged end where the pointer is.
  const display: WallData = useMemo(() => {
    if (!drag) return data
    return {
      ...data,
      walls: movePieceEnd(data.walls, drag.id, drag.end, drag.at, true),
      wallDoors: movePieceEnd(data.wallDoors, drag.id, drag.end, drag.at, true),
    }
  }, [data, drag])

  const gaps = useMemo(() => findGaps(display.walls), [display.walls])
  const selected = selectedId ? (display.walls.find((w) => w.id === selectedId) ?? display.wallDoors.find((d) => d.id === selectedId) ?? null) : null
  const type = selectedId ? pieceType(data, selectedId) : null

  const px = (p: Pt) => ({ x: grid.offsetX + p[0] * grid.cellPx, y: grid.offsetY + p[1] * grid.cellPx })
  const dot = (p: Pt, width: number, color: string, key: string, extra: Record<string, unknown> = {}) => {
    const q = px(p)
    return (
      <line key={key} x1={q.x} y1={q.y} x2={q.x + 0.01} y2={q.y} stroke={color} strokeWidth={width} strokeLinecap="round" vectorEffect="non-scaling-stroke" {...extra} />
    )
  }

  const layer: ReactNode = active ? (
    <g ref={layerRef} data-testid="wall-edit-layer">
      {/* In the select tool every piece is a 44px target. */}
      {tool === 'select' &&
        [...display.walls, ...display.wallDoors].map((w) => {
          const a = px(w.a)
          const b = px(w.b)
          return (
            <line key={`hit-${w.id}`} x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke="transparent" strokeWidth={HIT_PX} strokeLinecap="round"
              vectorEffect="non-scaling-stroke" pointerEvents="stroke" style={{ cursor: 'pointer' }} data-testid="wall-hit" data-piece-id={w.id}
              onPointerDown={(e) => { e.stopPropagation(); setSelectedId(w.id) }} />
          )
        })}
      {selected && (
        <line x1={px(selected.a).x} y1={px(selected.a).y} x2={px(selected.b).x} y2={px(selected.b).y} stroke={SELECT} strokeOpacity={0.55}
          strokeWidth={12} strokeLinecap="round" vectorEffect="non-scaling-stroke" pointerEvents="none" data-testid="wall-selected" />
      )}
      {selected && tool === 'select' &&
        (['a', 'b'] as const).map((end) => (
          <g key={`h-${end}`} data-testid={`wall-handle-${end}`}>
            {dot(selected[end], 18, SELECT, 'v', { pointerEvents: 'none' })}
            {dot(selected[end], 8, '#0b1220', 'c', { pointerEvents: 'none' })}
            {dot(selected[end], HIT_PX, 'transparent', 'hit', {
              pointerEvents: 'stroke', style: { cursor: 'grab', touchAction: 'none' },
              onPointerDown: (e: React.PointerEvent) => { e.stopPropagation(); setDrag({ id: selected.id, end, at: selected[end] }) },
            })}
          </g>
        ))}
      {gaps.map((g, i) => (
        <g key={`gap-${i}`} role="button" aria-label="Gap in the wall. Press to join the two ends." data-testid="wall-gap" tabIndex={0}
          style={{ cursor: 'pointer' }}
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => { e.stopPropagation(); edit({ ...data, walls: joinGap(data.walls, g) }) }}
          onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); edit({ ...data, walls: joinGap(data.walls, g) }) } }}>
          {dot(g.at, 22, '#0b1220', 'o', { pointerEvents: 'none' })}
          {dot(g.at, 14, GAP, 'i', { pointerEvents: 'none' })}
          {dot(g.at, HIT_PX, 'transparent', 'hit', { pointerEvents: 'stroke' })}
        </g>
      ))}
      {draft.length > 0 && (
        <g pointerEvents="none" data-testid="wall-draft">
          <polyline points={[...draft, ...(hover && tool === 'wall' ? [hover] : [])].map((p) => `${px(p).x},${px(p).y}`).join(' ')} fill="none"
            stroke={DRAFT} strokeWidth={3} strokeDasharray="7 5" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
          {draft.map((p, i) => dot(p, 9, DRAFT, `d${i}`))}
        </g>
      )}
      {doorStart && (
        <g pointerEvents="none" data-testid="door-draft">
          {hover && (
            <line x1={px(doorStart).x} y1={px(doorStart).y} x2={px(hover).x} y2={px(hover).y} stroke="#ffb020" strokeWidth={5} strokeDasharray="7 5"
              vectorEffect="non-scaling-stroke" />
          )}
          {dot(doorStart, 10, '#ffb020', 'ds')}
        </g>
      )}
      {hover && (tool === 'wall' || tool === 'door') && dot(hover, 7, DRAFT, 'hv', { pointerEvents: 'none', strokeOpacity: 0.7 })}
    </g>
  ) : null

  const setType = (t: PieceType) => {
    if (!selectedId) return
    const next = setPieceType(data, selectedId, t)
    if (next === data) return
    // A changed type may give the piece a new id (it moves between lists).
    const before = [...data.walls, ...data.wallDoors].map((w) => w.id)
    edit(next)
    const added = [...next.walls, ...next.wallDoors].find((w) => !before.includes(w.id))
    setSelectedId(added ? added.id : selectedId)
  }

  return {
    active, tool, setTool, selectedId, selected, type, free, setFree, draft, doorStart, gaps, display, layer,
    onBoardTap, onBoardHover, onBoardContext, finishRun: () => finishRun(), undo, redo,
    canUndo: hist.current.past.length > 0 || draft.length > 0 || !!doorStart, canRedo: hist.current.future.length > 0,
    removeSelected, setType,
    setLocked: (v: boolean) => selectedId && edit(setDoorLocked(data, selectedId, v)),
    joinAll: () => {
      const r = joinNearby(data.walls)
      if (r.count) edit({ ...data, walls: r.walls })
    },
    replaceAll: (m: Dd2vttMap) => edit({ walls: m.walls, wallDoors: m.wallDoors, lights: m.lights }),
    mapCells,
    onDone,
  }
}

export type WallEditor = ReturnType<typeof useWallEditor>

const TOOL_HELP: Record<WallTool, string> = {
  select: 'Tap a wall or door to pick it. Drag its round end handles to move it.',
  wall: 'Tap points to draw a wall. Tap the last point again, or press Finish, to end it. Hold Alt to place freely.',
  door: 'Tap two points on a wall to place a door. They snap to walls.',
  split: 'Tap a wall to cut it in two at that spot.',
}

const TYPES: { id: PieceType; label: string }[] = [
  { id: 'wall', label: 'Wall' },
  { id: 'window', label: 'Window' },
  { id: 'door', label: 'Door' },
  { id: 'secret', label: 'Secret door' },
]

/** The tool bar for editing walls. */
/** `onToggleDoor` swings the picked door open or shut (T-254); the page runs the swing and saves the new state. */
export function WallEditBar({ ed, onToggleDoor }: { ed: WallEditor; onToggleDoor?: (id: string) => void }) {
  const fileRef = useRef<HTMLInputElement>(null)
  const [pending, setPending] = useState<{ map: Dd2vttMap; note: string } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const btn = { minHeight: 44 }

  async function pick(file: File | undefined) {
    if (!file) return
    setError(null)
    setPending(null)
    if (dd2vttSizeCheck(file.size) === 'refuse') {
      setError(DD2VTT_TOO_BIG_MESSAGE)
      return
    }
    try {
      const r = parseDd2vtt(await file.text())
      if (!r.ok) {
        setError(r.error)
        return
      }
      let note = describeDd2vtt(r.map)
      const cells = ed.mapCells
      if (cells && (Math.abs(cells.cols - r.map.cols) > 1 || Math.abs(cells.rows - r.map.rows) > 1)) {
        note += ` The file is ${r.map.cols} × ${r.map.rows} squares but this map is about ${cells.cols} × ${cells.rows}, so the walls may not line up.`
      }
      setPending({ map: r.map, note })
    } catch {
      setError('Could not read that file. Try again, or export it from Dungeondraft once more.')
    } finally {
      if (fileRef.current) fileRef.current.value = ''
    }
  }

  const tools: { id: WallTool; label: string }[] = [
    { id: 'select', label: 'Select' },
    { id: 'wall', label: 'Draw wall' },
    { id: 'door', label: 'Door' },
    { id: 'split', label: 'Split' },
  ]
  const isDoor = ed.type === 'door' || ed.type === 'secret'
  return (
    <div className="battlemap-fogbar" data-testid="wall-edit-bar" style={{ flexWrap: 'wrap', gap: 8 }}>
      <span className="battlemap-fogbar-label"><Icon name="shield" size={14} /> Edit walls</span>
      <div className="seg-filter" role="group" aria-label="Wall tool">
        {tools.map((t) => (
          <button key={t.id} type="button" className={ed.tool === t.id ? 'active' : ''} aria-pressed={ed.tool === t.id} data-testid={`we-tool-${t.id}`}
            style={btn} onClick={() => ed.setTool(t.id)}>{t.label}</button>
        ))}
      </div>
      {(ed.draft.length >= 2) && (
        <button type="button" className="btn small primary" style={btn} data-testid="we-finish" onClick={ed.finishRun}>Finish wall</button>
      )}
      <button type="button" className="btn ghost small" style={btn} data-testid="we-undo" disabled={!ed.canUndo} onClick={ed.undo} title="Undo (Ctrl+Z)">Undo</button>
      <button type="button" className="btn ghost small" style={btn} data-testid="we-redo" disabled={!ed.canRedo} onClick={ed.redo} title="Redo (Ctrl+Shift+Z)">Redo</button>
      <label className="row" style={{ gap: 6, minHeight: 44, alignItems: 'center' }} title="Place points anywhere, not only on grid corners and edge middles. Holding Alt does the same for one tap.">
        <input type="checkbox" checked={ed.free} onChange={(e) => ed.setFree(e.target.checked)} data-testid="we-free" /> Free placement
      </label>
      {!ed.selected && <span className="faint" style={{ flexBasis: '100%', fontSize: 12 }}>{TOOL_HELP[ed.tool]}</span>}

      {ed.selected && ed.type && (
        <div className="row" style={{ gap: 8, flexWrap: 'wrap', flexBasis: '100%', alignItems: 'center' }} data-testid="we-type-panel">
          <span className="faint">Picked:</span>
          <div className="seg-filter" role="group" aria-label="Type">
            {TYPES.map((t) => (
              <button key={t.id} type="button" className={ed.type === t.id ? 'active' : ''} aria-pressed={ed.type === t.id} data-testid={`we-type-${t.id}`}
                style={btn} onClick={() => ed.setType(t.id)}>{t.label}</button>
            ))}
          </div>
          {isDoor && (
            <label className="row" style={{ gap: 6, minHeight: 44, alignItems: 'center' }}>
              <input type="checkbox" data-testid="we-locked" checked={!!(ed.selected as { locked?: boolean }).locked} onChange={(e) => ed.setLocked(e.target.checked)} /> Locked
            </label>
          )}
          {isDoor && onToggleDoor && (() => {
            const d = ed.selected as { id: string; open?: boolean; locked?: boolean }
            return (
              <button type="button" className="btn small" style={btn} data-testid="we-door-toggle" disabled={!!d.locked}
                title={d.locked ? 'Unlock the door first.' : undefined} onClick={() => onToggleDoor(d.id)}>
                {d.open ? 'Close door' : 'Open door'}
              </button>
            )
          })()}
          {isDoor && (ed.selected as { anim?: unknown }).anim !== undefined && (
            <span className="faint" style={{ flexBasis: '100%', fontSize: 12 }} data-testid="we-anim-note">
              This door has a picture. Moving either end removes the picture and keeps a plain door.
            </span>
          )}
          <button type="button" className="btn danger small" style={btn} data-testid="we-delete" onClick={ed.removeSelected} title="Delete (Delete key)">
            <Icon name="trash" size={13} color="inherit" /> Delete
          </button>
        </div>
      )}

      {ed.gaps.length > 0 && (
        <div className="row" style={{ gap: 8, alignItems: 'center', flexBasis: '100%' }} data-testid="we-gaps">
          <span>{ed.gaps.length} gap{ed.gaps.length === 1 ? '' : 's'}: ends that almost touch. Sight could slip through.</span>
          <button type="button" className="btn small" style={btn} data-testid="we-join-gaps" onClick={ed.joinAll}>Join {ed.gaps.length === 1 ? 'it' : 'them all'}</button>
        </div>
      )}

      <div className="row" style={{ gap: 8, flexWrap: 'nowrap', flexBasis: '100%', alignItems: 'center' }}>
        <button type="button" className="btn ghost small" style={{ ...btn, textAlign: 'left' }} data-testid="we-replace" onClick={() => fileRef.current?.click()}>
          <Icon name="upload" size={14} /> Replace walls from a new import
        </button>
        <input ref={fileRef} type="file" accept=".dd2vtt,.json,application/json" hidden data-testid="we-replace-file" onChange={(e) => pick(e.target.files?.[0])} />
        <button type="button" className="btn small primary" style={{ ...btn, marginLeft: 'auto' }} data-testid="we-done" onClick={ed.onDone}>Done</button>
      </div>
      {error && <p style={{ color: 'var(--danger)', fontSize: 13, flexBasis: '100%', margin: 0 }} role="alert">{error}</p>}
      {pending && (
        <div className="row" style={{ gap: 8, flexWrap: 'wrap', flexBasis: '100%', alignItems: 'center' }} role="alertdialog" aria-label="Replace walls" data-testid="we-replace-confirm">
          <span>This replaces the walls, doors and lights on this map. Tokens and fog stay. {pending.note}</span>
          <button type="button" className="btn danger small" style={btn} data-testid="we-replace-yes" onClick={() => { ed.replaceAll(pending.map); setPending(null) }}>Replace</button>
          <button type="button" className="btn ghost small" style={btn} onClick={() => setPending(null)}>Cancel</button>
        </div>
      )}
    </div>
  )
}
