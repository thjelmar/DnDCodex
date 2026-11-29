// T-151: the app moved from dndcodex.pages.dev to app.squonkstable.com. Browser data
// (IndexedDB) is per origin, so it doesn't follow players to the new address.

export const LEGACY_HOST = 'dndcodex.pages.dev'
export const APP_ORIGIN = 'https://app.squonkstable.com'

/** True when the page runs on the original address (and not a preview or the new host). */
export function isLegacyOrigin(host: string = window.location.hostname): boolean {
  return host === LEGACY_HOST
}
