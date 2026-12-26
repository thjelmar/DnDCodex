import type { ReactNode } from 'react'
import { DRAW_COLORS, DRAW_WIDTHS, type DrawTool } from '../../lib/drawings'
import { Icon } from '../Icon'

// The Draw tool's options (T-268): what to draw, color, thickness, undo and clear.

// Lucide icons (ISC license), credited on the Credits page.
const TOOLS: { tool: DrawTool['tool']; label: string; glyph: ReactNode }[] = [
  { tool: 'pen', label: 'Pen', glyph: <><path d="M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z" /><path d="m15 5 4 4" /></> },
  { tool: 'line', label: 'Line', glyph: <path d="M22 2 2 22" /> },
  { tool: 'arrow', label: 'Arrow', glyph: <><path d="M7 7h10v10" /><path d="M7 17 17 7" /></> },
  { tool: 'rect', label: 'Box', glyph: <rect width="18" height="18" x="3" y="3" rx="2" /> },
  { tool: 'circle', label: 'Circle', glyph: <circle cx="12" cy="12" r="10" /> },
  { tool: 'erase', label: 'Eraser', glyph: <><path d="M21 21H8a2 2 0 0 1-1.42-.587l-3.994-3.999a2 2 0 0 1 0-2.828l10-10a2 2 0 0 1 2.829 0l5.999 6a2 2 0 0 1 0 2.828L12.834 21" /><path d="m5.082 11.09 8.828 8.828" /></> },
]

interface Props {
  value: DrawTool
  onChange: (next: DrawTool) => void
  /** How many drawings this map (floor) has. */
  count: number
  onUndo: () => void
  onClear: () => void
}

export function DrawBar({ value, onChange, count, onUndo, onClear }: Props) {
  return (
    <div className="battlemap-fogbar battlemap-drawbar" data-testid="draw-bar">
      <span className="battlemap-fogbar-label"><Icon name="pencil" size={14} /> Draw</span>
      <div className="seg-filter" role="group" aria-label="What to draw">
        {TOOLS.map((t) => (
          <button key={t.tool} type="button" className={value.tool === t.tool ? 'active' : ''} aria-pressed={value.tool === t.tool} onClick={() => onChange({ ...value, tool: t.tool })}>
            <svg width={16} height={16} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden>{t.glyph}</svg>
            <span>{t.label}</span>
          </button>
        ))}
      </div>
      <div className="battlemap-draw-colors" role="group" aria-label="Color">
        {DRAW_COLORS.map((c) => (
          <button key={c.value} type="button" aria-label={c.name} title={c.name} aria-pressed={value.color === c.value} style={{ color: c.value }} onClick={() => onChange({ ...value, color: c.value, tool: value.tool === 'erase' ? 'pen' : value.tool })}>
            <span />
          </button>
        ))}
      </div>
      <div className="seg-filter" role="group" aria-label="Line thickness">
        {DRAW_WIDTHS.map((w) => (
          <button key={w.name} type="button" className={value.width === w.value ? 'active' : ''} aria-pressed={value.width === w.value} onClick={() => onChange({ ...value, width: w.value })}>{w.name}</button>
        ))}
      </div>
      <div className="battlemap-fogbar-actions">
        <button type="button" className="btn ghost small" onClick={onUndo} disabled={!count}>Undo</button>
        <button type="button" className="btn ghost small" onClick={onClear} disabled={!count}>Clear all</button>
      </div>
    </div>
  )
}
