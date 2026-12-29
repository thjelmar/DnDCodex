import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Icon } from './Icon'
import { SessionStatusBadge } from './SessionStatusBadge'
import { SessionPlanner } from './SessionPlanner'
import { useAuth } from '../auth/AuthProvider'
import { sessionStatus } from '../lib/sessionStatus'
import type { Campaign } from '../db/types'

// DM control for the next-session schedule on the campaign overview. The box is a
// button that opens the planner (month calendar to pick the date, copy-calendar
// link, and the RSVP tally). Writes the campaign's local fields (works offline,
// local-first) and mirrors to the cloud so players see it live.

export function NextSessionCard({
  campaign,
  plannerOnly,
}: {
  campaign: Campaign
  /** The card is hidden from the layout: only answer ?planner=1 links. */
  plannerOnly?: boolean
}) {
  const { user } = useAuth()
  const [open, setOpen] = useState(false)
  const status = sessionStatus(campaign, false)
  const [searchParams, setSearchParams] = useSearchParams()

  // A notification (player suggestion / RSVP) links here with ?planner=1 to open
  // the planner straight away; strip the param so closing it doesn't reopen it.
  useEffect(() => {
    if (searchParams.get('planner') !== '1') return
    setOpen(true)
    const next = new URLSearchParams(searchParams)
    next.delete('planner')
    setSearchParams(next, { replace: true })
  }, [searchParams, setSearchParams])

  const planner = open && (
    <SessionPlanner
      mode="dm"
      campaign={campaign}
      cloudCampaignId={campaign.id}
      schedule={campaign}
      signedIn={!!user}
      onClose={() => setOpen(false)}
    />
  )
  if (plannerOnly) return <>{planner}</>

  const unscheduled = status.kind === 'none'
  return (
    <div className="next-session">
      <button className="next-session-trigger" onClick={() => setOpen(true)}>
        <span className="row" style={{ gap: 10, alignItems: 'center', minWidth: 0 }}>
          <span className="next-session-label">Next session</span>
          <SessionStatusBadge status={status} />
        </span>
        <span className="next-session-cta">
          <Icon name={unscheduled ? 'plus' : 'pencil'} size={13} />
          {unscheduled ? 'Plan and set date' : 'Manage'}
        </span>
      </button>

      {planner}
    </div>
  )
}
