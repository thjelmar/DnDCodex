import { useState, type CSSProperties } from 'react'
import { useMatch, useNavigate } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db/db'
import { useAuth } from '../auth/AuthProvider'
import { JoinCampaignModal } from '../auth/JoinCampaignModal'
import { pinSlot } from '../lib/campaignPins'
import { demoGuard } from '../lib/demo'
import { formatDate, todayISODate } from '../lib/format'
import { ROLE_GROUP, campaignBase, groupByRole } from '../lib/menu'
import { useCampaignPins } from '../lib/useCampaignPins'
import { Modal } from './Modal'
import { PinButton } from './PinButton'

/** "Switch campaign" (T-269): every campaign you run or play in, with its pin, and the ways
 *  to add one. */
export function CampaignSwitcher({ onClose, onAddPlayerCampaign }: { onClose: () => void; onAddPlayerCampaign: () => void }) {
  const navigate = useNavigate()
  const { user } = useAuth()
  const [joining, setJoining] = useState(false)
  const gmMatch = useMatch('/campaign/:campaignId/*')
  const playerMatch = useMatch('/player/:campaignId/*')
  const here = (gmMatch ?? playerMatch)?.params.campaignId
  const campaigns = useLiveQuery(() => db.campaigns.orderBy('updatedAt').reverse().filter((c) => !c.archived).toArray(), [])
  const pins = useCampaignPins()
  const today = todayISODate()

  if (joining) return <JoinCampaignModal onClose={onClose} />

  const go = (to: string) => {
    onClose()
    navigate(to)
  }

  return (
    <Modal title="Switch campaign" onClose={onClose}>
      <div className="switcher">
        {groupByRole(campaigns ?? [], pins).map((g) => (
          <section key={g.slot}>
            <h3>{ROLE_GROUP[g.slot]}</h3>
            {g.campaigns.map((c) => {
              const note =
                c.id === here
                  ? 'You’re here'
                  : [
                      pins?.[pinSlot(c)]?.id === c.id ? 'Pinned' : null,
                      c.nextSessionDate && c.nextSessionDate >= today ? `Next session: ${formatDate(c.nextSessionDate)}` : 'No session set',
                    ]
                      .filter(Boolean)
                      .join(' · ')
              return (
                <div key={c.id} className={`switch-row${c.id === here ? ' here' : ''}`} style={{ '--camp': c.color } as CSSProperties}>
                  <button type="button" className="switch-open" onClick={() => go(campaignBase(c))}>
                    <span className="camp-dot" style={{ background: c.color }} aria-hidden />
                    <span>
                      <b>{c.name}</b>
                      <small>{note}</small>
                    </span>
                  </button>
                  <PinButton campaign={c} inSidebar />
                </div>
              )
            })}
          </section>
        ))}
        <div className="row wrap switch-actions">
          <button className="btn small" onClick={() => go('/')}>See them all on Home</button>
          <button className="btn small" onClick={demoGuard(() => go('/?new=1'))}>New campaign</button>
          {user && <button className="btn small" onClick={demoGuard(() => setJoining(true))}>Join with a code</button>}
          <button
            className="btn small"
            onClick={demoGuard(() => {
              onClose()
              onAddPlayerCampaign()
            })}
          >
            Add a campaign you play in
          </button>
        </div>
      </div>
    </Modal>
  )
}
