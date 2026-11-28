import type { EntityKind } from '../db/types'
import type { IconName } from '../components/Icon'

// The built-in label icon for each entity kind, drawn from the app's own icon
// set (components/Icon.tsx). Search results, backlinks, entity links, the Run
// screen and the Map views all read from here so a kind looks the same
// everywhere. User-chosen emojis (token icons and so on) are not part of this.
export const ENTITY_KIND_ICON: Record<EntityKind, IconName> = {
  campaign: 'scroll',
  session: 'book',
  npc: 'user',
  location: 'pin',
  item: 'swords',
  note: 'file-text',
  playernote: 'book',
}
