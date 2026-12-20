import { useCampaign } from './CampaignLayout'
import { PlayersPanel } from '../auth/InvitePlayers'

/** Players › Joined (T-269): the invite, and who has joined. */
export function PlayersPage() {
  const campaign = useCampaign()
  return (
    <div>
      <h2>Joined players</h2>
      <PlayersPanel campaign={{ id: campaign.id, name: campaign.name }} />
    </div>
  )
}
