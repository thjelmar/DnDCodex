import { useEffect, useRef, useState } from 'react'
import { Modal } from './Modal'
import { quickRoll, rollExpression, type RollMode, type RollResult } from '../lib/dice'
import { setPrivateRolls, shareRoll } from '../lib/tableDice'
import { useTableDice } from '../lib/useTableDice'

const DICE = [4, 6, 8, 10, 12, 20, 100]
export const HISTORY_KEY = 'dnd-codex-dice-history'
export const MAX_HISTORY = 20

export function loadHistory(): RollResult[] {
  try {
    const raw = localStorage.getItem(HISTORY_KEY)
    return raw ? (JSON.parse(raw) as RollResult[]) : []
  } catch {
    return []
  }
}

export function DiceRoller({ open, onClose }: { open: boolean; onClose: () => void }) {
  if (!open) return null
  return (
    <Modal
      title="Dice Roller"
      onClose={onClose}
      footer={
        <button className="btn" onClick={onClose}>
          Close
        </button>
      }
    >
      <DicePanel />
    </Modal>
  )
}

/** The roller itself — used in the ⌘E modal and inline on the Run screen.
 *  `compact` tightens spacing for a narrow column. */
export function DicePanel({ compact = false }: { compact?: boolean }) {
  // Dice picked but not yet rolled, in the order first tapped: [sides, how many].
  const [pick, setPick] = useState<[number, number][]>([])
  const [modifier, setModifier] = useState(0)
  const [mode, setMode] = useState<RollMode>('normal')
  const [expr, setExpr] = useState('')
  const [history, setHistory] = useState<RollResult[]>(loadHistory)
  const exprRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    localStorage.setItem(HISTORY_KEY, JSON.stringify(history.slice(0, MAX_HISTORY)))
  }, [history])

  const latest = history[0]
  // During a live session the shared list replaces this device's own log (T-266).
  const table = useTableDice()

  function record(result: RollResult | null) {
    if (!result) return
    setHistory((h) => [result, ...h].slice(0, MAX_HISTORY))
    shareRoll(result)
  }

  // A tap on a die only picks it. Nothing rolls until the player taps Roll.
  function pickDie(sides: number) {
    setPick((p) =>
      p.some(([s]) => s === sides)
        ? p.map(([s, n]) => (s === sides ? [s, Math.min(100, n + 1)] : [s, n]))
        : [...p, [sides, 1]],
    )
  }

  const pickText = pick.map(([s, n]) => `${n}d${s}`).join(' + ')
  const modText = modifier ? ` ${modifier > 0 ? '+' : '-'} ${Math.abs(modifier)}` : ''
  const canRoll = pick.length > 0 || !!expr.trim()

  function roll() {
    if (pick.length === 1) {
      record(quickRoll(pick[0][1], pick[0][0], modifier, mode, Date.now()))
      setPick([])
    } else if (pick.length > 1) {
      record(rollExpression(pick.map(([s, n]) => `${n}d${s}`).join('+') + (modifier ? (modifier > 0 ? '+' : '-') + Math.abs(modifier) : ''), Date.now()))
      setPick([])
    } else {
      const result = rollExpression(expr, Date.now())
      if (result) {
        record(result)
        setExpr('')
      } else if (expr.trim()) {
        // Keep the field so the player can fix the expression.
        exprRef.current?.focus()
      }
    }
  }

  return (
    <div className={`dice-panel${compact ? ' compact' : ''}`}>
      {table.connected && (
        <div className="roll-share">
          {table.isDm && (
            <label className="roll-private">
              <input type="checkbox" checked={table.privateRolls} onChange={(e) => setPrivateRolls(e.target.checked)} />
              Private rolls
            </label>
          )}
          <span className="faint">
            {table.isDm && table.privateRolls ? 'Private rolls are on. Only you see your rolls.' : 'Everyone in the session sees your rolls.'}
          </span>
        </div>
      )}

      {/* Latest result */}
      <div className="card dice-latest">
        {latest ? (
          <>
            <div style={{ fontSize: compact ? 34 : 46, fontFamily: 'var(--serif)', lineHeight: 1, color: 'var(--accent)' }}>
              {latest.total}
            </div>
            <div className="muted" style={{ marginTop: 8 }}>
              <span className="faint">{latest.expression} · </span>
              {latest.terms.map((t, i) => (
                <span key={i}>
                  {t.rolls.length > 0 && (
                    <>
                      [
                      {t.rolls.map((r, j) => (
                        <span
                          key={j}
                          style={{
                            fontWeight: t.keptIndex === j ? 700 : 400,
                            opacity: t.keptIndex !== undefined && t.keptIndex !== j ? 0.4 : 1,
                            textDecoration:
                              t.keptIndex !== undefined && t.keptIndex !== j ? 'line-through' : 'none',
                            color: r === maxFace(t.label) ? 'var(--good)' : undefined,
                          }}
                        >
                          {r}
                          {j < t.rolls.length - 1 ? ', ' : ''}
                        </span>
                      ))}
                      ]{' '}
                    </>
                  )}
                  {t.rolls.length === 0 && <span>{t.label} </span>}
                </span>
              ))}
            </div>
          </>
        ) : (
          <div className="faint">Roll a die to get started.</div>
        )}
      </div>

      {/* Quantity / modifier / advantage controls */}
      <div className="row wrap" style={{ gap: 12, marginBottom: 12, alignItems: 'flex-end' }}>
        <div className="field" style={{ margin: 0, width: 90 }}>
          <label>Modifier</label>
          <input
            type="number"
            className="input"
            value={modifier}
            onChange={(e) => setModifier(Number(e.target.value) || 0)}
          />
        </div>
        <div className="field" style={{ margin: 0, flex: 1, minWidth: 180 }}>
          <label>d20 roll</label>
          <div className="dice-mode">
            {(['disadvantage', 'normal', 'advantage'] as RollMode[]).map((m) => (
              <button
                key={m}
                className={mode === m ? 'active' : ''}
                onClick={() => setMode(m)}
                title={m}
              >
                {m === 'normal' ? 'Normal' : m === 'advantage' ? 'Adv' : 'Dis'}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Dice buttons */}
      <div className="dice-grid">
        {DICE.map((sides) => (
          <button key={sides} className="die-btn" onClick={() => pickDie(sides)}>
            <span className="die-label">d{sides}</span>
            {pick.find(([s]) => s === sides) && <span className="die-count" aria-hidden="true">{pick.find(([s]) => s === sides)![1]}</span>}
          </button>
        ))}
      </div>

      {/* What is picked, then the Roll button */}
      <div className="dice-pick" data-testid="dice-pick">
        <span className={pick.length ? '' : 'faint'}>{pick.length ? `${pickText}${modText}` : 'Tap dice to pick them, then tap Roll.'}</span>
        {pick.length > 0 && (
          <button className="btn ghost small" onClick={() => setPick([])}>
            Clear
          </button>
        )}
      </div>
      <button className="btn primary dice-roll-btn" onClick={roll} disabled={!canRoll} data-testid="dice-roll">
        Roll
      </button>

      {/* Custom expression */}
      <div className="row" style={{ gap: 8, marginTop: 14 }}>
        <input
          ref={exprRef}
          className="input"
          placeholder="Custom roll, e.g. 2d6+3 or 1d8+1d6"
          value={expr}
          onChange={(e) => setExpr(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && expr.trim() && roll()}
        />
      </div>

      {table.connected && <TableLog />}

      {/* History */}
      {!table.connected && history.length > 1 && (
        <div style={{ marginTop: 18 }}>
          <div className="row between" style={{ alignItems: 'center', marginBottom: 6 }}>
            <div className="sidebar-heading" style={{ margin: 0 }}>
              Log
            </div>
            <button className="btn ghost small" onClick={() => setHistory([])}>
              Clear
            </button>
          </div>
          <div style={{ maxHeight: 150, overflowY: 'auto' }}>
            {history.slice(1).map((r, i) => (
              <div key={i} className="row between" style={{ padding: '4px 2px', fontSize: 13 }}>
                <span className="faint">{r.expression}</span>
                <span>
                  {r.terms
                    .filter((t) => t.rolls.length)
                    .map((t) => `[${t.rolls.join(', ')}]`)
                    .join(' ')}{' '}
                  <strong style={{ color: 'var(--text)' }}>= {r.total}</strong>
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}

function TableLog() {
  const { rolls } = useTableDice()
  return (
    <div className="roll-log" data-testid="table-rolls">
      <div className="sidebar-heading" style={{ margin: '0 0 6px' }}>
        Table rolls
      </div>
      {rolls.length === 0 && <p className="faint roll-log-empty">No rolls yet this session.</p>}
      <ul>
        {rolls.map((r) => (
          <li key={r.id} data-testid="table-roll">
            <span className="roll-who">
              <b>{r.mine ? 'You' : r.n}</b>
              {r.d && !r.mine && r.n !== 'DM' && <span className="roll-tag">DM</span>}
              {r.state === 'private' && <span className="roll-tag">Private</span>}
              {r.state === 'unsent' && <span className="roll-tag warn">Not sent</span>}
              <span className="faint">
                {r.l ? `${r.l} · ` : ''}
                {r.x} {r.g.map((g) => `[${g.r.map((f, i) => (g.i !== undefined && g.i !== i ? `(${f})` : f)).join(', ')}${g.m ? ', …' : ''}]`).join(' ')}
              </span>
            </span>
            <strong>{r.total}</strong>
          </li>
        ))}
      </ul>
    </div>
  )
}

// Best-effort: highlight a natural-max die (e.g. a 20 on a d20) green.
function maxFace(label: string): number {
  const m = /d(\d+)/.exec(label)
  return m ? parseInt(m[1], 10) : -1
}
