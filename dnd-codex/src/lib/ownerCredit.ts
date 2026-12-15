// The credit line for maps the site owner made. Kept free of imports so a plain
// Node test can load it (scripts/ownerCredit.test.mjs).
export const OWNER_CREDIT = 'Original map by Tavernbreaker Targ'

// What the line said before the rename (T-227). Rows published earlier, and scenes
// already copied into campaigns, may still hold it, so it is matched and shown as
// the new text rather than rewritten everywhere.
const LEGACY_OWNER_CREDIT = 'Original map by the D&D Codex owner'

/** The `credit` column is capped at 200 characters (migration 0042). */
export const CREDIT_COLUMN_MAX = 200

/**
 * Longest artist credits the owner can type (T-228). The saved credit is the credit
 * line, a newline, then these credits, so the cap leaves room for the owner line
 * (34 characters) plus the newline inside the 200-character column. No database
 * change is needed.
 */
export const ARTIST_CREDITS_MAX = 160

/** The credit text to show or compare: the old owner line reads as the new one. */
export function displayCredit(credit: string): string {
  const [first, ...rest] = credit.split('\n')
  return [first === LEGACY_OWNER_CREDIT ? OWNER_CREDIT : first, ...rest].join('\n')
}

/** Artist credits as typed: plain text on one line, trimmed, and no longer than the cap. */
export function cleanArtistCredits(raw: string): string {
  return raw
    .replace(/[\u0000-\u001f\u007f]+/g, ' ')
    .replace(/ {2,}/g, ' ')
    .trim()
    .slice(0, ARTIST_CREDITS_MAX)
    .trim()
}

/** The value saved in the `credit` column: the credit line, then the artist credits on a new line. */
export function joinCredit(line: string, artists: string): string {
  return [line.trim(), cleanArtistCredits(artists)].filter(Boolean).join('\n')
}

/** Splits a saved credit back into its credit line and its artist credits. */
export function splitCredit(credit: string): { line: string; artists: string } {
  const i = credit.indexOf('\n')
  return i < 0 ? { line: credit, artists: '' } : { line: credit.slice(0, i), artists: credit.slice(i + 1) }
}

/** The whole credit on one line, for the library card. */
export function creditOneLine(credit: string): string {
  return displayCredit(credit).split('\n').filter(Boolean).join(' · ')
}
