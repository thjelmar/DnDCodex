// The credit line for maps the site owner made. Kept free of imports so a plain
// Node test can load it (scripts/ownerCredit.test.mjs).
export const OWNER_CREDIT = 'Original map by Tavernbreaker Targ'

// What the line said before the rename (T-227). Rows published earlier, and scenes
// already copied into campaigns, may still hold it, so it is matched and shown as
// the new text rather than rewritten everywhere.
const LEGACY_OWNER_CREDIT = 'Original map by the D&D Codex owner'

/** The credit text to show or compare: the old owner line reads as the new one. */
export function displayCredit(credit: string): string {
  return credit === LEGACY_OWNER_CREDIT ? OWNER_CREDIT : credit
}
