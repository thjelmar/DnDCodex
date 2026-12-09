// T-169: the Tickets gate compares the signed-in email with the admin emails.
// TICKETS_ADMIN_EMAIL is a private extra admin; a mail-style value ("Name <address>")
// must reduce to the bare address.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { adminEmails } from '../functions/api/bug-reports.ts'

test('a bare address is trimmed and lowercased', () => {
  assert.deepEqual(adminEmails({ BUG_ADMIN_EMAIL: '  Owner@Example.com ' }), ['owner@example.com'])
})

test('a "Name <address>" value reduces to the address', () => {
  assert.deepEqual(adminEmails({ BUG_REPORT_TO: "Squonk's Table <Owner@Example.com>" }), [
    'owner@example.com',
  ])
})

test('BUG_ADMIN_EMAIL wins over BUG_REPORT_TO', () => {
  assert.deepEqual(
    adminEmails({ BUG_ADMIN_EMAIL: 'me@example.com', BUG_REPORT_TO: 'Inbox <inbox@example.com>' }),
    ['me@example.com'],
  )
})

test('the private TICKETS_ADMIN_EMAIL is an admin alongside the bug-report one', () => {
  assert.deepEqual(
    adminEmails({ TICKETS_ADMIN_EMAIL: ' Me@Personal.example ', BUG_REPORT_TO: 'Inbox <inbox@example.com>' }),
    ['me@personal.example', 'inbox@example.com'],
  )
})

test('TICKETS_ADMIN_EMAIL alone is enough, and duplicates collapse', () => {
  assert.deepEqual(adminEmails({ TICKETS_ADMIN_EMAIL: 'me@example.com' }), ['me@example.com'])
  assert.deepEqual(
    adminEmails({ TICKETS_ADMIN_EMAIL: 'me@example.com', BUG_ADMIN_EMAIL: 'ME@example.com' }),
    ['me@example.com'],
  )
})

test('nothing configured gives no admins', () => {
  assert.deepEqual(adminEmails({}), [])
})
