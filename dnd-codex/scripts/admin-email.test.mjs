// T-169: the Tickets gate compares the signed-in email with the admin email.
// A mail-style value ("Name <address>") must reduce to the bare address.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { adminEmail } from '../functions/api/bug-reports.ts'

test('a bare address is trimmed and lowercased', () => {
  assert.equal(adminEmail({ BUG_ADMIN_EMAIL: '  Owner@Example.com ' }), 'owner@example.com')
})

test('a "Name <address>" value reduces to the address', () => {
  assert.equal(
    adminEmail({ BUG_REPORT_TO: "Squonk's Table <Owner@Example.com>" }),
    'owner@example.com',
  )
})

test('BUG_ADMIN_EMAIL wins over BUG_REPORT_TO', () => {
  assert.equal(
    adminEmail({ BUG_ADMIN_EMAIL: 'me@example.com', BUG_REPORT_TO: 'Inbox <inbox@example.com>' }),
    'me@example.com',
  )
})

test('nothing configured gives an empty string', () => {
  assert.equal(adminEmail({}), '')
})
