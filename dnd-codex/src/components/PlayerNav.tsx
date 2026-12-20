import { useLocation } from 'react-router-dom'
import { PLAYER_PLACES, placeFor } from '../lib/menu'
import { SubTabs } from './SubTabs'

/** The player side's subtabs: only the pages the DM shares are grouped, so only they get a
 *  row. The pages themselves are picked in the side menu (T-269). */
export function PlayerNav({ campaignId }: { campaignId: string }) {
  const base = `/player/${campaignId}`
  const path = useLocation().pathname
  const sub = path.startsWith(base) ? path.slice(base.length).replace(/^\/+/, '') : ''
  const place = placeFor(PLAYER_PLACES, sub)
  if (!place || place.tabs.length < 2) return null
  return <SubTabs base={base} tabs={place.tabs} label={`${place.label} pages`} />
}
