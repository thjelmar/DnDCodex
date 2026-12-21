import { createContext, useContext, useEffect } from 'react'
import { createPortal } from 'react-dom'
import type { RollMode } from '../lib/dice'
import { signed } from '../lib/statblock'
import { dismissTapRoll, rollD20, rollDamage, setTapMode, useTapRoll } from '../lib/tapRoll'

const MODES: { mode: RollMode; text: string; name: string }[] = [
  { mode: 'disadvantage', text: 'Dis', name: 'Disadvantage' },
  { mode: 'normal', text: 'Normal', name: 'Normal' },
  { mode: 'advantage', text: 'Adv', name: 'Advantage' },
]

/** Wraps a sheet someone else is only looking at: bonuses show as plain text and nothing rolls. */
export const ReadOnlySheetContext = createContext(false)

/** Advantage or disadvantage for the next d20 tapped on this sheet. Clears after that roll. */
export function TapRollBar() {
  const { mode } = useTapRoll()
  if (useContext(ReadOnlySheetContext)) return null
  return (
    <div className="tap-roll-bar" role="group" aria-label="Next d20 roll">
      <span className="tap-roll-bar-label">Tap to roll</span>
      <div className="dice-mode">
        {MODES.map((m) => (
          <button key={m.mode} type="button" className={mode === m.mode ? 'active' : ''} aria-pressed={mode === m.mode} aria-label={m.name} title={m.name} onClick={() => setTapMode(m.mode)}>
            {m.text}
          </button>
        ))}
      </div>
    </div>
  )
}

/** A bonus that rolls a d20 when tapped: a check, a save, a skill or an attack. */
export function RollBonus({ label, bonus, text, className = '' }: { label: string; bonus: number; text?: string; className?: string }) {
  if (useContext(ReadOnlySheetContext)) return <span className={className}>{text ?? signed(bonus)}</span>
  return (
    <button
      type="button"
      className={`tap-roll ${className}`}
      aria-label={`Roll ${label} ${signed(bonus)}`}
      onClick={(e) => {
        e.stopPropagation()
        rollD20(label, bonus)
      }}
    >
      {text ?? signed(bonus)}
    </button>
  )
}

/** Damage dice that roll when tapped. */
export function RollDamage({ label, expression, text, className = '' }: { label: string; expression: string; text?: string; className?: string }) {
  if (useContext(ReadOnlySheetContext)) return <span className={className}>{text ?? expression}</span>
  return (
    <button
      type="button"
      className={`tap-roll ${className}`}
      aria-label={`Roll ${label}`}
      onClick={(e) => {
        e.stopPropagation()
        rollDamage(label, expression)
      }}
    >
      {text ?? expression}
    </button>
  )
}

const SHOW_MS = 9000

/** The result of the last tapped roll, over the page. Mounted once, in the app shell. */
export function TapRollToast() {
  const { last } = useTapRoll()
  useEffect(() => {
    if (!last) return
    const t = window.setTimeout(dismissTapRoll, SHOW_MS)
    return () => window.clearTimeout(t)
  }, [last])
  if (!last) return null
  const { result } = last
  return createPortal(
    <div className="tap-roll-toast" role="status" aria-live="polite" data-testid="tap-roll-toast" onClick={dismissTapRoll}>
      <span className="tap-roll-total" data-testid="tap-roll-total">{result.total}</span>
      <span className="tap-roll-text">
        <b>{last.label}</b>
        {last.private && <span className="roll-tag">Private</span>}
        <span className="faint">
          {result.expression}{' '}
          {result.terms
            .filter((t) => t.rolls.length)
            .map((t, i) => (
              <span key={i} data-testid="tap-roll-dice">
                [
                {t.rolls.map((r, j) => (
                  <span key={j} className={t.keptIndex !== undefined && t.keptIndex !== j ? 'tap-roll-dropped' : t.keptIndex !== undefined ? 'tap-roll-kept' : ''}>
                    {r}
                    {j < t.rolls.length - 1 ? ', ' : ''}
                  </span>
                ))}
                ]{' '}
              </span>
            ))}
        </span>
      </span>
    </div>,
    document.body,
  )
}
