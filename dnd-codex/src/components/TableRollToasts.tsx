import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { useTableDice } from '../lib/useTableDice'

const SHOW_MS = 6000

/** Other people's rolls, shown briefly over the page (the map and full screen included). */
export function TableRollToasts() {
  const table = useTableDice()
  const [now, setNow] = useState(() => Date.now())
  const shown = table.connected ? table.rolls.filter((r) => !r.mine && now - r.at < SHOW_MS).slice(0, 3) : []
  const newest = table.rolls[0]?.id
  useEffect(() => setNow(Date.now()), [newest])
  useEffect(() => {
    if (!shown.length) return
    const t = window.setTimeout(() => setNow(Date.now()), 500)
    return () => window.clearTimeout(t)
  })
  return createPortal(
    <div className="roll-toasts" role="status" aria-live="polite" data-testid="roll-toasts">
      {shown.map((r) => (
        <div key={r.id} className="roll-toast">
          <span className="roll-toast-total">{r.total}</span>
          <span className="roll-toast-text">
            <b>{r.n}</b>
            {r.d && r.n !== 'DM' && <span className="roll-tag">DM</span>}
            <span className="faint">{r.l ? `${r.l} · ` : ''}{r.x}</span>
          </span>
        </div>
      ))}
    </div>,
    document.body,
  )
}
