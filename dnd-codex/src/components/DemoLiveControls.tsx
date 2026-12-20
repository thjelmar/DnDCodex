import { useState } from 'react'
import { demoDm, useDemoLive } from '../lib/demoLive'
import { isDemo } from '../lib/demo'
import { Icon } from './Icon'
import { HideFromPlayersButton } from './PlayerSharing'

/** The lodge map's animated doors (data/demoLodgeMap.ts), in words. */
const DOOR_NAMES: Record<string, string> = { d1: 'storeroom door', d2: 'bedroom door', d3: 'front door' }

/**
 * "Demo controls": plays the DM for the faux live session (lib/demoLive.ts), so one person
 * can try the whole player side alone. Rendered only in the demo, on the player session page.
 */
export function DemoLiveControls() {
  const demo = useDemoLive()
  // Collapsed into a header pill so the map keeps the first screen; the panel floats over the page.
  const [open, setOpen] = useState(false)
  const [target, setTarget] = useState('')
  if (!isDemo()) return null
  const c = demo.combat
  const rows = c ? [...c.rows].sort((a, b) => a.sortOrder - b.sortOrder) : []
  const pick = rows.find((r) => r.id === target) ?? rows[0]
  const tokenId = demo.tokens.find((t) => t.id === target)?.id ?? demo.tokens[0]?.id
  return (
    <section className={`demo-ctl${open ? ' open' : ''}`} data-testid="demo-controls" aria-label="Demo controls">
      <button type="button" className="demo-ctl-head" data-testid="demo-controls-toggle" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
        <Icon name="play" size={13} /> <b>Demo controls</b>
        <span className="demo-ctl-caret">{open ? 'Hide' : 'Show'}</span>
      </button>
      {open && (
        <div className="demo-ctl-body card">
          <p className="faint demo-ctl-intro">You are the player. These buttons play the DM. Nothing leaves your browser.</p>
          <div className="demo-ctl-row">
            <button type="button" className="btn small" data-testid="demo-ask" onClick={demoDm.askInitiative}>Ask players for initiative</button>
            <button type="button" className="btn small primary" data-testid="demo-start" onClick={demoDm.startCombat}>Start combat</button>
            <button type="button" className="btn small" data-testid="demo-next" onClick={demoDm.nextTurn} disabled={c?.phase !== 'active'}>Next turn</button>
            <button type="button" className="btn small" data-testid="demo-add" onClick={demoDm.addCombatant}>Add a wolf</button>
            <button type="button" className="btn small" data-testid="demo-end" onClick={demoDm.endCombat} disabled={!c}>End combat</button>
            <button type="button" className="btn small" data-testid="demo-ping" onClick={demoDm.ping}>Ping the map</button>
            <button type="button" className="btn small" data-testid="demo-roll" onClick={demoDm.roll}>Roll as the DM</button>
            <button type="button" className="btn small ghost" data-testid="demo-reset" onClick={demoDm.reset}>Reset demo</button>
          </div>
          <div className="demo-ctl-row" data-testid="demo-maps">
            {demo.scene?.doors ? (
              <>
                <button type="button" className="btn small" data-testid="demo-map-cellar" onClick={demoDm.showCellar}>Back to the cellar map</button>
                {demo.scene.doors.map((d, i) => (
                  <button key={d.id} type="button" className="btn small" data-testid={`demo-door-${d.id}`} onClick={() => demoDm.toggleDoor(d.id)}>
                    {d.open ? 'Close' : 'Open'} {DOOR_NAMES[d.id] ?? `door ${i + 1}`}
                  </button>
                ))}
                <button type="button" className="btn small" data-testid="demo-lighting" aria-pressed={!!demo.scene.grid.lighting} onClick={demoDm.toggleLighting}>
                  {demo.scene.grid.lighting ? 'Turn off dynamic lighting' : 'Turn on dynamic lighting'}
                </button>
                <button type="button" className="btn small" data-testid="demo-auto-fog" aria-pressed={!!demo.scene.fog} onClick={demoDm.toggleAutoFog}>
                  {demo.scene.fog ? 'Turn off automatic fog' : 'Turn on automatic fog'}
                </button>
              </>
            ) : (
              <button type="button" className="btn small" data-testid="demo-map-doors" onClick={() => void demoDm.showLodge()}>Show a map with doors</button>
            )}
          </div>
          <div className="demo-ctl-row" data-testid="demo-staged">
            <button
              type="button"
              className="btn small"
              data-testid="demo-stage"
              onClick={demoDm.stageHidden}
              disabled={!c || demo.staged.length >= 2}
              title={c ? 'Add an enemy players can’t see yet' : 'Ask players for initiative first'}
            >
              Stage a hidden enemy
            </button>
            {demo.staged.map((e) => (
              <span key={e.id} className="demo-ctl-staged">
                {e.name}
                <HideFromPlayersButton name={e.name} hidden={e.hidden} onHide={(h) => demoDm.setHidden(e.id, h)} />
              </span>
            ))}
          </div>
          <div className="demo-ctl-row">
            <label className="demo-ctl-lbl">
              Combatant
              <select className="input" value={pick?.id ?? ''} onChange={(e) => setTarget(e.target.value)} disabled={!rows.length} data-testid="demo-target">
                {rows.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
              </select>
            </label>
            <button type="button" className="btn small" disabled={!pick} onClick={() => pick && demoDm.hp(pick.id, -5)}>Damage 5</button>
            <button type="button" className="btn small" disabled={!pick} onClick={() => pick && demoDm.hp(pick.id, 5)}>Heal 5</button>
            <button type="button" className="btn small" disabled={!pick} onClick={() => pick && demoDm.toggleCondition(pick.id, 'Prone')}>Toggle Prone</button>
          </div>
          <div className="demo-ctl-row">
            <label className="demo-ctl-lbl">
              Token
              <select className="input" value={tokenId ?? ''} onChange={(e) => setTarget(e.target.value)} data-testid="demo-token">
                {demo.tokens.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
              </select>
            </label>
            {([['←', -1, 0], ['→', 1, 0], ['↑', 0, -1], ['↓', 0, 1]] as const).map(([glyph, dc, dr]) => (
              <button key={glyph} type="button" className="btn small" aria-label={`Move token ${glyph}`} onClick={() => tokenId && demoDm.moveToken(tokenId, dc, dr)}>{glyph}</button>
            ))}
          </div>
          <p className="faint demo-ctl-log" aria-live="polite" data-testid="demo-log">{demo.log[0]}</p>
        </div>
      )}
    </section>
  )
}
