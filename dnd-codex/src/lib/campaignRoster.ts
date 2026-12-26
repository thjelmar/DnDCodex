// The member list behind tableRoster.ts for one campaign. The demo has no member
// list and nothing untrusted to check: its messages are all made on this device.

import { getCampaignMembers } from '../auth/cloud'
import { isDemo } from './demo'
import type { PingMsg } from './pings'
import { createTableRoster } from './tableRoster'

/** Wrap a channel listener so it only hears checked senders. `stop` drops anything still waiting. */
export function checkedListener(campaignId: string, onMsg: (m: PingMsg) => void) {
  const roster = isDemo() ? null : createTableRoster(() => getCampaignMembers(campaignId))
  let stopped = false
  const deliver = (m: PingMsg) => {
    if (!stopped) onMsg(m)
  }
  return {
    listen: (m: PingMsg) => void (roster ? roster.verify(m, deliver) : deliver(m)),
    stop: () => void (stopped = true),
  }
}
