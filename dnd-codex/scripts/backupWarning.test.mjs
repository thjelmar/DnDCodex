import { test } from 'node:test'
import assert from 'node:assert/strict'
import { backupWarning, hiddenMapsNote } from '../src/lib/backupWarning.ts'

test('no warning when nothing is left out', () => {
  assert.equal(backupWarning(0, 0), null)
  assert.equal(hiddenMapsNote(0), null)
})

test('hidden maps (an account that is not signed in) are called out, singular and plural', () => {
  assert.match(backupWarning(1, 0), /1 saved map belongs to an account you aren't signed in to, so it isn't in the backup/)
  assert.match(backupWarning(3, 0), /3 saved maps belong to an account/)
  assert.match(hiddenMapsNote(2), /2 saved maps belong to an account you aren't signed in to\. Sign in to see them\./)
})

test('maps without their image are called out too, and both can show together', () => {
  const both = backupWarning(2, 1)
  assert.match(both, /2 saved maps belong/)
  assert.match(both, /1 saved map is in the backup without its image/)
})
