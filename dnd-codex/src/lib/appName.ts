/**
 * The product name, defined once. Display text only: never use it for storage keys,
 * database names, sync channels, routes, or file names, because those must keep their
 * existing values so saved player data stays reachable.
 *
 * Files that can't import this (index.html, public/manifest.webmanifest, functions/api/*)
 * hold the literal name and point back here. Update them with this constant.
 */
export const APP_NAME = "Squonk's Table"
/** Short form for tight spaces, such as the installed-app label on a home screen. */
export const APP_SHORT_NAME = "Squonk's"
