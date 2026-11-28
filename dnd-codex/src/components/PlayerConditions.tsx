import { useEffect, useState } from 'react'
import { CONDITIONS, conditionMeta } from '../lib/combat'
import { setMyConditions, type LiveCombatRow } from '../auth/liveCombat'
import { toggleCondition } from '../lib/playerConditions'

/**
 * Conditions a player sets on their own character (T-136): a chip per condition, on or off. Used in
 * the session panel's Me tab and on the card that opens on the player's own token. It writes
 * through `set_my_conditions`, so the server refuses any row that is not theirs; the DM's client
 * then adopts the change and the board shows it on the token.
 */
export function PlayerConditions({ cloudCampaignId, row }: { cloudCampaignId: string; row: LiveCombatRow }) {
  const [error, setError] = useState<string | null>(null)
  const [pending, setPending] = useState<string[] | null>(null)
  // Show the pick at once; the live row catches up when the write comes back over Realtime.
  const value = pending ?? row.conditions
  // The live row changing (our own write coming back, or the DM overriding) replaces the pick.
  const liveKey = row.conditions.join('|')
  useEffect(() => setPending(null), [liveKey])
  async function toggle(cond: string) {
    const next = toggleCondition(value, cond)
    setPending(next)
    setError(null)
    try {
      await setMyConditions(cloudCampaignId, row.id, next)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not change your conditions.')
      setPending(null)
    }
  }
  return (
    <div className="pl-conds-edit" data-testid="my-conditions" role="group" aria-label={`Conditions for ${row.name}`}>
      {CONDITIONS.map((cond) => {
        const on = value.includes(cond)
        const m = conditionMeta(cond)
        return (
          <button
            key={cond}
            type="button"
            className={`pl-cond-toggle${on ? ' on' : ''}`}
            style={on ? { borderColor: m.color, color: m.color } : undefined}
            aria-pressed={on}
            onClick={() => toggle(cond)}
          >
            {cond}
          </button>
        )
      })}
      {error && <p role="alert" style={{ flexBasis: '100%', margin: 0, fontSize: 12, color: 'var(--danger, #dc2626)' }}>{error}</p>}
    </div>
  )
}

/** The own-token card's control: a button that opens the same chips under the status card. */
export function OwnTokenConditions({ cloudCampaignId, row }: { cloudCampaignId: string; row: LiveCombatRow }) {
  const [open, setOpen] = useState(false)
  return (
    <div className="pl-token-conds">
      <button type="button" className="btn small pl-token-conds-btn" data-testid="token-conditions-toggle" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        {open ? 'Done' : 'Conditions'}
      </button>
      {open && <PlayerConditions cloudCampaignId={cloudCampaignId} row={row} />}
    </div>
  )
}
