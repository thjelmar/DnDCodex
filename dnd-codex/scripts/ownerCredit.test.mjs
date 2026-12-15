import { test } from 'node:test'
import assert from 'node:assert/strict'
import { OWNER_CREDIT, displayCredit } from '../src/lib/ownerCredit.ts'

test('the owner credit reads Tavernbreaker Targ', () => {
  assert.equal(OWNER_CREDIT, 'Original map by Tavernbreaker Targ')
})

test('the old owner credit shows as the new one', () => {
  assert.equal(displayCredit('Original map by the D&D Codex owner'), OWNER_CREDIT)
})

test('other credits are left alone', () => {
  assert.equal(displayCredit('Art by Someone Else'), 'Art by Someone Else')
  assert.equal(displayCredit(''), '')
})

import {
  ARTIST_CREDITS_MAX,
  CREDIT_COLUMN_MAX,
  cleanArtistCredits,
  creditOneLine,
  joinCredit,
  splitCredit,
} from '../src/lib/ownerCredit.ts'

test('artist credits are saved after the owner credit and read back', () => {
  const saved = joinCredit(OWNER_CREDIT, 'Map by 2-Minute Tabletop')
  assert.equal(saved, `${OWNER_CREDIT}\nMap by 2-Minute Tabletop`)
  assert.deepEqual(splitCredit(saved), { line: OWNER_CREDIT, artists: 'Map by 2-Minute Tabletop' })
})

test('an empty or blank box keeps the owner credit unchanged', () => {
  assert.equal(joinCredit(OWNER_CREDIT, ''), OWNER_CREDIT)
  assert.equal(joinCredit(OWNER_CREDIT, '   '), OWNER_CREDIT)
  assert.deepEqual(splitCredit(OWNER_CREDIT), { line: OWNER_CREDIT, artists: '' })
})

test('existing single-line credits still read the same', () => {
  assert.equal(displayCredit('Art by Someone Else'), 'Art by Someone Else')
  assert.equal(creditOneLine('Art by Someone Else'), 'Art by Someone Else')
  assert.equal(displayCredit('Original map by the D&D Codex owner'), OWNER_CREDIT)
})

test('the old owner line is updated even with artist credits after it', () => {
  assert.equal(displayCredit('Original map by the D&D Codex owner\nMap by X'), `${OWNER_CREDIT}\nMap by X`)
})

test('artist credits are trimmed and limited so the whole credit fits the 200-character column', () => {
  assert.equal(cleanArtistCredits('  Map by X  '), 'Map by X')
  const long = cleanArtistCredits('a'.repeat(500))
  assert.equal(long.length, ARTIST_CREDITS_MAX)
  assert.ok(joinCredit(OWNER_CREDIT, long).length <= CREDIT_COLUMN_MAX)
})

test('artist credits are plain text on one line', () => {
  assert.equal(cleanArtistCredits('Map by X\nSecond\r\nline\ttab'), 'Map by X Second line tab')
  // Markup is not removed or turned into anything; it stays literal text that the page shows as typed.
  assert.equal(cleanArtistCredits('<b>Map</b> https://x.test'), '<b>Map</b> https://x.test')
  assert.equal(splitCredit(joinCredit(OWNER_CREDIT, 'a\nb')).artists, 'a b')
})

test('the card shows the credit on one line', () => {
  assert.equal(creditOneLine(`${OWNER_CREDIT}\nMap by X`), `${OWNER_CREDIT} · Map by X`)
})
