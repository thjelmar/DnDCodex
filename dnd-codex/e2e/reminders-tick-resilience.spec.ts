import { test, expect } from '@playwright/test'
import { onRequest, scheduleStart } from '../functions/api/reminders-tick'

// Security audit N3: one schedule row with a bad timezone or bad date must not stop
// reminders for every other campaign.

const SECRET = 'test-secret'
const A = '00000000-0000-4000-8000-00000000000a'
const B = '00000000-0000-4000-8000-00000000000b'
const C = '00000000-0000-4000-8000-00000000000c'
const D = '00000000-0000-4000-8000-00000000000d'
const USER = '00000000-0000-4000-8000-0000000000f1'

/** A session starting 30 minutes from now, as a UTC wall clock: the "1 hour before" mark is due. */
function soon() {
  const t = new Date(Date.now() + 30 * 60 * 1000)
  const iso = t.toISOString()
  return { date: iso.slice(0, 10), time: iso.slice(11, 16) }
}

interface Row { campaign_id: string; next_date: unknown; next_time: string | null; timezone: unknown }

async function runTick(rows: Row[]) {
  const posted: { path: string; body: string }[] = []
  const realFetch = globalThis.fetch
  const realError = console.error
  const logs: string[] = []
  console.error = (...a: unknown[]) => { logs.push(a.join(' ')) }
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input)
    const json = (v: unknown) => new Response(JSON.stringify(v), { status: 200 })
    if (url.includes('/rest/v1/session_schedule')) return json(rows)
    if (url.includes('/rest/v1/campaign_members')) return json([{ user_id: USER }])
    if (url.includes('/rest/v1/campaigns')) return json([{ name: 'Camp' }])
    if (url.includes('/rest/v1/profiles')) return json([])
    if (url.includes('/rest/v1/reminder_log') && init?.method === 'POST') {
      const body = JSON.parse(String(init.body)) as Record<string, unknown>[]
      return json(body.map((b, i) => ({ id: `log-${i}`, ...b })))
    }
    if (url.includes('/rest/v1/notifications')) {
      posted.push({ path: 'notifications', body: String(init?.body) })
      return new Response(null, { status: 201 })
    }
    return json([])
  }) as typeof fetch
  try {
    const res = await onRequest({
      request: new Request('https://x.test/api/reminders-tick', { method: 'POST', headers: { 'x-reminders-secret': SECRET } }),
      env: { REMINDERS_CRON_SECRET: SECRET, SUPABASE_SERVICE_ROLE_KEY: 'service-key', REMINDERS_DEFAULT_TZ: 'UTC' },
    })
    return { res, body: (await res.json()) as Record<string, number>, posted, logs }
  } finally {
    globalThis.fetch = realFetch
    console.error = realError
  }
}

test.describe('reminders tick resilience (N3)', () => {
  test('bad rows do not stop the good ones', async () => {
    const { date, time } = soon()
    const { res, body, posted, logs } = await runTick([
      { campaign_id: A, next_date: date, next_time: time, timezone: 'Not/AZone' }, // bad tz -> default tz
      { campaign_id: B, next_date: 'garbage', next_time: time, timezone: 'UTC' }, // bad date -> failed
      { campaign_id: C, next_date: 12345, next_time: time, timezone: 'UTC' }, // wrong type -> failed
      { campaign_id: D, next_date: date, next_time: time, timezone: 'UTC' }, // good
    ])
    expect(res.status).toBe(200)
    expect(body.schedules).toBe(4)
    expect(body.failed).toBe(2)
    expect(body.processed).toBe(2)
    expect(body.skipped).toBe(0)
    expect(body.tzFallbacks).toBe(1)
    expect(body.sentInapp).toBe(2)
    const campaigns = posted.flatMap((p) => (JSON.parse(p.body) as { campaign_id: string }[]).map((n) => n.campaign_id))
    expect(campaigns.sort()).toEqual([A, D])
    // Logs name the campaign only, never the service key or secret.
    expect(logs).toHaveLength(2)
    expect(logs[0]).toContain(B)
    expect(logs[0]).toContain('bad next_date')
    expect(logs[1]).toContain(C)
    expect(logs[1]).toContain('TypeError')
    expect(logs.join('\n')).not.toMatch(/service-key|test-secret/)
  })

  test('an empty or already-past row is skipped, not failed', async () => {
    const { body } = await runTick([
      { campaign_id: A, next_date: null, next_time: null, timezone: null },
      { campaign_id: B, next_date: '2020-01-01', next_time: '19:00', timezone: 'UTC' },
    ])
    expect(body).toMatchObject({ processed: 0, skipped: 2, failed: 0 })
  })

  test('a valid timezone gives the same instant as before', () => {
    const r = scheduleStart({ next_date: '2026-12-04', next_time: '19:00', timezone: 'America/New_York' }, 'UTC')
    expect(r.tzFallback).toBe(false)
    expect(new Date(r.startMs).toISOString()).toBe('2026-12-05T00:00:00.000Z')
  })

  test('an invalid timezone falls back to the default, then UTC', () => {
    const a = scheduleStart({ next_date: '2026-12-04', next_time: '19:00', timezone: 'Bogus' }, 'America/New_York')
    expect(a).toMatchObject({ tzFallback: true })
    expect(new Date(a.startMs).toISOString()).toBe('2026-12-05T00:00:00.000Z')
    const b = scheduleStart({ next_date: '2026-12-04', next_time: '19:00', timezone: 'Bogus' }, 'AlsoBogus')
    expect(new Date(b.startMs).toISOString()).toBe('2026-12-04T19:00:00.000Z')
  })

  test('a malformed date or time throws', () => {
    expect(() => scheduleStart({ next_date: 'nope', next_time: null, timezone: null }, 'UTC')).toThrow()
    expect(() => scheduleStart({ next_date: '2026-12-04', next_time: 'xx', timezone: null }, 'UTC')).toThrow()
  })
})
