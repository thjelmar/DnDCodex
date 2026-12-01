import { test, expect } from '@playwright/test'
import { reminderEmail, escapeHtml, headerSafe } from '../functions/api/reminders-tick'

// Security audit M2: a campaign owner picks the campaign name, and the reminder job emails
// every member from the squonkstable.com sender. The name must not become HTML in the body
// or a second header line in the subject.

const APP = 'https://app.example.test/'

test.describe('reminder email (M2)', () => {
  test('the campaign name is escaped in the body', () => {
    const name = '<a href="https://evil.test">Verify your account</a><img src=https://evil.test/t.gif>'
    const { html } = reminderEmail('day', name, '2026-12-04', '19:00', APP)
    expect(html).not.toContain('<a href="https://evil.test"')
    expect(html).not.toContain('<img')
    expect(html).toContain('&lt;a href=&quot;https://evil.test&quot;&gt;Verify your account&lt;/a&gt;')
    // The app's own link is still there.
    expect(html).toContain(`<a href="${APP}"`)
  })

  test('the subject has no CR or LF', () => {
    const { subject } = reminderEmail('hour', 'Camp\r\nBcc: victim@example.test', '2026-12-04', null, APP)
    expect(subject).not.toMatch(/[\r\n]/)
    expect(subject).toBe('Session in about an hour — Camp Bcc: victim@example.test')
  })

  test('a normal name reads the same as before', () => {
    const { subject, html } = reminderEmail('start', 'Frozen City', '2026-12-04', '19:00', APP)
    expect(subject).toBe('Session starting now — Frozen City')
    expect(html).toContain('<h2 style="margin:0 0 8px">Frozen City</h2>')
    expect(html).toContain('Friday, December 4 at 7:00 PM')
  })

  test('helpers', () => {
    expect(escapeHtml(`<&>"'`)).toBe('&lt;&amp;&gt;&quot;&#39;')
    expect(headerSafe('a\u0000b\u2028c\td')).toBe('a b c d')
    expect(headerSafe('x'.repeat(400)).length).toBe(150)
    expect(reminderEmail('day', '\r\n', '2026-12-04', null, APP).subject).toBe('Session tomorrow — Campaign')
  })
})
