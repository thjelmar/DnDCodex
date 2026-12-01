import { test, expect } from '@playwright/test'
import { onRequestPost, MAX_BODY, MAX_CONTEXT, cleanEmail, capContext } from '../functions/api/bug-report'

// Security audit H5: POST /api/bug-report is open to anyone (by design), so it caps what a
// request can store and send, and it never trusts a client-supplied account id. These tests
// call the Pages Function directly with fetch stubbed, and record what it would send to
// Supabase (storage + token check) and Resend (email).

const SUPABASE = 'https://supabase.test'
const env = {
  RESEND_API_KEY: 'resend-test-key',
  BUG_REPORT_TO: 'owner@example.test',
  SUPABASE_URL: SUPABASE,
  SUPABASE_SERVICE_ROLE_KEY: 'service-role-test-key',
}

interface Sent {
  stored: Record<string, unknown> | null
  email: Record<string, unknown> | null
  authChecks: string[]
}

let realFetch: typeof fetch
let sent: Sent

test.beforeEach(() => {
  realFetch = globalThis.fetch
  sent = { stored: null, email: null, authChecks: [] }
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input)
    const headers = new Headers(init?.headers)
    if (url === `${SUPABASE}/auth/v1/user`) {
      const token = (headers.get('authorization') || '').replace(/^Bearer\s+/i, '')
      sent.authChecks.push(token)
      if (token === 'good-token') {
        return new Response(JSON.stringify({ id: 'verified-user-id', email: 'player@example.test' }), { status: 200 })
      }
      return new Response('{"msg":"invalid JWT"}', { status: 401 })
    }
    if (url.startsWith(`${SUPABASE}/rest/v1/bug_reports`)) {
      sent.stored = JSON.parse(String(init?.body))
      return new Response(JSON.stringify([{ number: 7 }]), { status: 201 })
    }
    if (url === 'https://api.resend.com/emails') {
      sent.email = JSON.parse(String(init?.body))
      return new Response('{"id":"x"}', { status: 200 })
    }
    throw new Error(`unexpected fetch ${url}`)
  }) as typeof fetch
})

test.afterEach(() => {
  globalThis.fetch = realFetch
})

function post(body: string | Record<string, unknown>, headers: Record<string, string> = {}) {
  const request = new Request('https://app.example.test/api/bug-report', {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...headers },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  })
  return onRequestPost({ request, env })
}

test.describe('bug report limits (H5)', () => {
  test('an anonymous report still works', async () => {
    const res = await post({ description: 'The map is blank', reporterEmail: 'someone@example.test' })
    expect(res.status).toBe(200)
    expect(sent.stored?.user_id).toBeNull()
    expect(sent.stored?.reporter_email).toBe('someone@example.test')
    expect(sent.email?.reply_to).toBe('someone@example.test')
    expect(String(sent.email?.text)).toContain('someone@example.test (unverified)')
    expect(sent.authChecks).toEqual([])
  })

  test('a declared Content-Length over the cap is refused before reading', async () => {
    const res = await post({ description: 'x' }, { 'content-length': String(MAX_BODY + 1) })
    expect(res.status).toBe(413)
    expect(sent.stored).toBeNull()
    expect(sent.email).toBeNull()
  })

  test('a body over the cap is refused while reading when the header is missing or false', async () => {
    const big = JSON.stringify({ description: 'x', context: { pad: 'a'.repeat(MAX_BODY) } })
    // No Content-Length header (a Request built from a string doesn't set one).
    expect((await post(big)).status).toBe(413)
    // A Content-Length that understates the size.
    expect((await post(big, { 'content-length': '100' })).status).toBe(413)
    expect(sent.stored).toBeNull()
    expect(sent.email).toBeNull()
  })

  test('context is capped at about 16 KB of JSON', async () => {
    const res = await post({ description: 'x', context: { recentErrors: ['e'.repeat(MAX_CONTEXT * 3)] } })
    expect(res.status).toBe(200)
    const ctx = sent.stored?.context as Record<string, unknown>
    expect(ctx.truncated).toBe(true)
    expect(JSON.stringify(ctx).length).toBeLessThanOrEqual(MAX_CONTEXT)
    // A small context passes through untouched; a non-object becomes {}.
    expect(capContext({ language: 'en' })).toEqual({ language: 'en' })
    expect(capContext('a string')).toEqual({})
    expect(capContext([1, 2])).toEqual({})
  })

  test('route, user agent, and app version are cut to short lengths', async () => {
    await post({ description: 'x', route: 'r'.repeat(5000), userAgent: 'u'.repeat(5000), appVersion: 'v'.repeat(5000) })
    expect(String(sent.stored?.route).length).toBe(512)
    expect(String(sent.stored?.user_agent).length).toBe(512)
    expect(String(sent.stored?.app_version).length).toBe(64)
    // Non-strings are dropped, not stored.
    await post({ description: 'x', route: { evil: true }, userAgent: 42 })
    expect(sent.stored?.route).toBeNull()
    expect(sent.stored?.user_agent).toBeNull()
  })

  test('an overlong description is still refused', async () => {
    expect((await post({ description: 'd'.repeat(8001) })).status).toBe(400)
  })

  test('reporterEmail must be one plain address before it becomes reply_to', async () => {
    expect(cleanEmail('a@b.co')).toBe('a@b.co')
    expect(cleanEmail('  a@b.co  ')).toBe('a@b.co')
    for (const bad of [
      'not-an-email',
      'a@b',
      'Victim <victim@example.test>',
      'a@b.co, other@example.test',
      'a@b.co\r\nBcc: x@example.test',
      `${'a'.repeat(250)}@b.co`,
      42,
      null,
    ]) {
      expect(cleanEmail(bad), String(bad)).toBeNull()
    }
    await post({ description: 'x', reporterEmail: 'Victim <victim@example.test>' })
    expect(sent.stored?.reporter_email).toBeNull()
    expect(sent.email?.reply_to).toBeUndefined()
  })

  test('a client-supplied userId is dropped without a valid token', async () => {
    await post({ description: 'x', userId: 'someone-elses-id' })
    expect(sent.stored?.user_id).toBeNull()
    await post({ description: 'x', userId: 'someone-elses-id' }, { authorization: 'Bearer forged-token' })
    expect(sent.authChecks).toEqual(['forged-token'])
    expect(sent.stored?.user_id).toBeNull()
  })

  test('a valid token sets the account id from Supabase, not from the body', async () => {
    await post(
      { description: 'x', userId: 'someone-elses-id', reporterEmail: 'Player@Example.test' },
      { authorization: 'Bearer good-token' },
    )
    expect(sent.stored?.user_id).toBe('verified-user-id')
    expect(String(sent.email?.text)).toContain('Player@Example.test (matches the signed-in account)')
  })

  test('the email subject is one line', async () => {
    await post({ description: 'First line\rBcc: x@example.test\nsecond line' })
    expect(String(sent.email?.subject)).not.toMatch(/[\r\n]/)
  })

  test('a non-object body is refused', async () => {
    expect((await post('null')).status).toBe(400)
    expect((await post('[1]')).status).toBe(400)
    expect((await post('{"description": 5}')).status).toBe(400)
  })
})

test('a signed-out visitor can still send a report, with no token attached', async ({ page }) => {
  const posts: { auth: string | null; body: Record<string, unknown> }[] = []
  await page.route('**/api/bug-report', (route) => {
    const req = route.request()
    posts.push({ auth: req.headers()['authorization'] ?? null, body: req.postDataJSON() })
    return route.fulfill({ json: { ok: true, stored: true } })
  })
  await page.goto('/#/')
  await page.getByRole('button', { name: 'Report something' }).first().click()
  await page.locator('#bug-desc').fill('Signed-out report')
  await page.getByRole('button', { name: 'Send report' }).click()
  await expect.poll(() => posts.length).toBe(1)
  expect(posts[0].auth).toBeNull()
  expect(posts[0].body.description).toBe('Signed-out report')
})
