// The side menu's model (T-269): the campaign places, their subtabs, and the rules for
// grouping campaigns. Pure, so the tests cover it without a browser. The menu itself is
// components/SideMenu.tsx; the subtab rows are components/SubTabs.tsx.
//
// Routes didn't move when the places did: every `to` here is the URL the page always had,
// so bookmarks, search results and notification links still open the right page. The one
// new route is `players` (who joined, with the invite).
import type { IconName } from '../components/Icon'
import type { Campaign } from '../db/types'
import { pinSlot, type PinSlot, type ResolvedPins } from './campaignPins'

export interface Tab {
  /** Route segment after the campaign base ('' is the base itself). */
  to: string
  label: string
  /** Other segments that keep this tab current. */
  also?: string[]
}

export interface Place {
  key: string
  label: string
  icon: IconName
  /** One page, or several shown as subtabs. The menu link opens the first. */
  tabs: Tab[]
}

export const GM_PLACES: Place[] = [
  { key: 'overview', label: 'Overview', icon: 'layout', tabs: [{ to: '', label: 'Overview' }] },
  {
    key: 'sessions',
    label: 'Sessions',
    icon: 'calendar',
    tabs: [
      { to: 'sessions', label: 'Sessions' },
      { to: 'timeline', label: 'Timeline' },
      { to: 'tables', label: 'Tables' },
    ],
  },
  {
    key: 'maps',
    label: 'Maps',
    icon: 'map',
    tabs: [
      { to: 'worldmap', label: 'World Map' },
      { to: 'battlemap', label: 'Battle Map' },
    ],
  },
  {
    key: 'world',
    label: 'World',
    icon: 'globe',
    tabs: [
      { to: 'notes', label: 'World notes' },
      { to: 'npcs', label: 'NPCs', also: ['families', 'races'] },
      { to: 'locations', label: 'Locations' },
      { to: 'items', label: 'Items' },
      // The page once called "Map" (the thought map).
      { to: 'map', label: 'Connections' },
    ],
  },
  {
    key: 'players',
    label: 'Players',
    icon: 'users',
    tabs: [
      { to: 'players', label: 'Joined' },
      { to: 'handouts', label: 'Handouts' },
      { to: 'gallery', label: 'Gallery' },
      { to: 'loot', label: 'Loot' },
    ],
  },
]

export const PLAYER_PLACES: Place[] = [
  { key: 'overview', label: 'My notes', icon: 'book', tabs: [{ to: '', label: 'My notes' }] },
  { key: 'characters', label: 'My sheet', icon: 'user', tabs: [{ to: 'characters', label: 'My sheet' }] },
  { key: 'story', label: 'Story so far', icon: 'scroll', tabs: [{ to: 'story', label: 'Story so far' }] },
  {
    key: 'shared',
    label: 'Shared',
    icon: 'share',
    tabs: [
      { to: 'handouts', label: 'Handouts' },
      { to: 'gallery', label: 'Gallery' },
      { to: 'worldmap', label: 'World map' },
      { to: 'loot', label: 'Party loot' },
    ],
  },
]

/** The pills inside the NPCs tab. */
export const PEOPLE_PAGES: Tab[] = [
  { to: 'npcs', label: 'NPCs' },
  { to: 'families', label: 'Families' },
  { to: 'races', label: 'Races' },
]

/** Reached from the World place's "Manage tags" link. */
export const TAGS_PAGE: Tab = { to: 'tags', label: 'Tags' }

const covers = (t: Tab, sub: string) => t.to === sub || !!t.also?.includes(sub)

/** The place a campaign sub-route belongs to, or undefined. */
export function placeFor(places: Place[], sub: string): Place | undefined {
  if (places === GM_PLACES && sub === TAGS_PAGE.to) return places.find((p) => p.key === 'world')
  return places.find((p) => p.tabs.some((t) => covers(t, sub)))
}

export const tabCurrent = covers

/** The breadcrumb's name for a Game Master sub-route ('' → Overview), or null if unknown. */
export function campaignPageLabel(sub: string): string | null {
  const own = [...PEOPLE_PAGES, TAGS_PAGE].find((t) => t.to === sub)
  if (own) return own.label
  for (const p of GM_PLACES) {
    const tab = p.tabs.find((t) => t.to === sub)
    if (tab) return tab.label
  }
  return null
}

/** The breadcrumb after the campaign name: the menu's name for the place, then the page's
 *  own name when it differs ("Players" / "Joined"). Empty on the Overview. */
export function campaignCrumbs(sub: string): string[] {
  if (sub === '') return []
  const names = [placeFor(GM_PLACES, sub)?.label, campaignPageLabel(sub)]
  return names.filter((n, i): n is string => !!n && names.indexOf(n) === i)
}

export const campaignBase = (c: Pick<Campaign, 'id' | 'role'>) =>
  `/${pinSlot(c) === 'player' ? 'player' : 'campaign'}/${c.id}`

/** Two letters for the collapsed menu's campaign tile. */
export function shortName(name: string): string {
  const words = name.trim().split(/\s+/).filter((w) => !/^(the|of|a|an)$/i.test(w))
  const letters = words.length > 1 ? words[0][0] + words[1][0] : (words[0] ?? name.trim()).slice(0, 2)
  return letters.toUpperCase() || '?'
}

export const ROLE_TEXT: Record<PinSlot, string> = { dm: 'You run this', player: 'You play in this' }
export const ROLE_CHIP: Record<PinSlot, string> = { dm: 'You run it', player: 'You play' }
export const ROLE_GROUP: Record<PinSlot, string> = { dm: 'You run', player: 'You play in' }

/** "You run" and "You play in", pinned first, otherwise in the given order. Empty groups are left out. */
export function groupByRole(
  campaigns: readonly Campaign[],
  pins: ResolvedPins | undefined,
): { slot: PinSlot; campaigns: Campaign[] }[] {
  return (['dm', 'player'] as const)
    .map((slot) => ({
      slot,
      campaigns: campaigns
        .filter((c) => pinSlot(c) === slot)
        .sort((a, b) => Number(pins?.[slot]?.id === b.id) - Number(pins?.[slot]?.id === a.id)),
    }))
    .filter((g) => g.campaigns.length > 0)
}

/** The campaigns the menu shows: the pinned ones, then the one you're in if it isn't pinned. */
export function menuCampaigns(pins: ResolvedPins | undefined, current: Campaign | null | undefined): Campaign[] {
  const pinned = [pins?.dm, pins?.player].filter((c): c is Campaign => !!c)
  return current && !pinned.some((c) => c.id === current.id) ? [...pinned, current] : pinned
}

/** Game Master tools are left out of the menu for someone who only plays. This only tidies
 *  the menu: the pages stay open to anyone with the link, as before. */
export function showGmTools(campaigns: readonly Campaign[]): boolean {
  const live = campaigns.filter((c) => !c.archived)
  return live.some((c) => pinSlot(c) === 'dm') || !live.some((c) => pinSlot(c) === 'player')
}
