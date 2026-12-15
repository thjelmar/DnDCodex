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
