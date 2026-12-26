import { test, expect } from '@playwright/test'
import { onRequestPost, MAX_BODY, MAX_MEMBERS, MAX_NAME } from '../functions/api/voice-roster'

// Security audit 2, N2: the voice bot posts its roster to POST /api/voice-roster with a
// shared secret, and the function broadcasts it server-side to each linked campaign's
// private "voice:<campaign id>" topic. These tests call the Pages Function directly with
// fetch stubbed, and record what it would read from and send to Supabase.

const SUPABASE = 'https://supabase.test'
const SECRET = 'voice-roster-test-secret'
const env = { SUPABASE_URL: SUPABASE, SUPABASE_SERVICE_ROLE_KEY: 'service-role-test-key', VOICE_ROSTER_SECRET: SECRET }

const GUILD = '111111111111111111'
const CHANNEL = '222222222222222222'
const CAMP_LIVE = 'aaaaaaaa-0000-4000-8000-000000000001'
const CAMP_REC = 'bbbbbbbb-0000-4000-8000-000000000002'

interface Seen {
  lookups: string[]
  broadcasts: { messages: { topic: string; event: string; payload: Record<string, unknown>; private: boolean }[] }[]
  authHeaders: string[]
}

let realFetch: typeof fetch
let seen: Seen
let liveRows: unknown[]
let recRows: unknown[]

test.beforeEach(() => {
  realFetch = globalThis.fetch
  seen = { lookups: [], broadcasts: [], authHeaders: [] }
  liveRows = [{ campaign_id: CAMP_LIVE }]
  recRows = [{ campaign_id: CAMP_REC }, { campaign_id: CAMP_LIVE }]
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input)
    seen.authHeaders.push(new Headers(init?.headers).get('authorization') || '')
    if (url.startsWith(`${SUPABASE}/rest/v1/live_sessions`)) {
      seen.lookups.push(url)
      return new Response(JSON.stringify(liveRows), { status: 200 })
    }
    if (url.startsWith(`${SUPABASE}/rest/v1/records`)) {
      seen.lookups.push(url)
      return new Response(JSON.stringify(recRows), { status: 200 })
    }
    if (url === `${SUPABASE}/realtime/v1/api/broadcast`) {
      seen.broadcasts.push(JSON.parse(String(init?.body)))
      return new Response('', { status: 202 })
    }
    throw new Error(`unexpected fetch ${url}`)
  }) as typeof fetch
})

test.afterEach(() => {
  globalThis.fetch = realFetch
})

const member = (over: Record<string, unknown> = {}) => ({
  id: '333333333333333333',
  name: 'Pat',
  avatar: 'https://cdn.discordapp.com/avatars/333333333333333333/abc.png?size=64',
  bot: false,
  muted: true,
  deafened: false,
  speaking: true,
  ...over,
})
const roster = (over: Record<string, unknown> = {}) => ({
  guildId: GUILD,
  channelId: CHANNEL,
  members: [member()],
  recording: true,
  ...over,
})

function post(body: string | Record<string, unknown>, auth: string | null = `Bearer ${SECRET}`, e: Record<string, string> = env) {
  const headers: Record<string, string> = { 'content-type': 'application/json' }
  if (auth !== null) headers.authorization = auth
  const request = new Request('https://app.example.test/api/voice-roster', {
    method: 'POST',
    headers,
    body: typeof body === 'string' ? body : JSON.stringify(body),
  })
  return onRequestPost({ request, env: e })
}

test('the right secret broadcasts a private roster to every linked campaign, once each', async () => {
  const res = await post(roster())
  expect(res.status).toBe(200)
  expect(await res.json()).toEqual({ ok: true, campaigns: 2 })

  // Both link sources are read, filtered on this guild and channel.
  expect(seen.lookups.some((u) => u.includes(`discord_voice=eq.${GUILD}/${CHANNEL}`))).toBe(true)
  expect(seen.lookups.some((u) => u.includes(`data->>discordVoiceChannelId=eq.${CHANNEL}`) && u.includes(`data->>discordGuildId=eq.${GUILD}`))).toBe(true)

  expect(seen.broadcasts).toHaveLength(1)
  const msgs = seen.broadcasts[0].messages
  expect(msgs.map((m) => m.topic).sort()).toEqual([`voice:${CAMP_LIVE}`, `voice:${CAMP_REC}`])
  for (const m of msgs) {
    expect(m.private).toBe(true)
    expect(m.event).toBe('voice')
    expect(m.payload).toMatchObject({ channelId: CHANNEL, recording: true })
    expect((m.payload.members as unknown[])).toHaveLength(1)
  }
  // Supabase calls use the service role, never the bot's secret.
  expect(seen.authHeaders.every((h) => h === 'Bearer service-role-test-key')).toBe(true)
})

test('a missing or wrong secret is refused before anything is read or sent', async () => {
  for (const auth of [null, '', 'Bearer ', 'Bearer wrong-secret', `Bearer ${SECRET}x`, SECRET.slice(0, -1)]) {
    const res = await post(roster(), auth)
    expect(res.status, `auth=${auth}`).toBe(401)
  }
  expect(seen.lookups).toHaveLength(0)
  expect(seen.broadcasts).toHaveLength(0)
})

test('with no secret configured, the endpoint stays dark', async () => {
  const res = await post(roster(), 'Bearer ', { SUPABASE_URL: SUPABASE, SUPABASE_SERVICE_ROLE_KEY: 'k' })
  expect(res.status).toBe(503)
  const res2 = await post(roster(), `Bearer ${SECRET}`, { SUPABASE_URL: SUPABASE, VOICE_ROSTER_SECRET: SECRET })
  expect(res2.status).toBe(503)
  expect(seen.broadcasts).toHaveLength(0)
})

test('a channel no campaign links to is accepted quietly and broadcasts nothing', async () => {
  liveRows = []
  recRows = []
  const res = await post(roster())
  expect(res.status).toBe(200)
  expect(await res.json()).toEqual({ ok: true, campaigns: 0 })
  expect(seen.broadcasts).toHaveLength(0)
})

test('size limits: an oversized body or member list is refused', async () => {
  const big = await post(JSON.stringify(roster({ pad: 'x'.repeat(MAX_BODY) })))
  expect(big.status).toBe(413)
  const many = await post(roster({ members: Array.from({ length: MAX_MEMBERS + 1 }, (_, i) => member({ id: String(100000 + i) })) }))
  expect(many.status).toBe(400)
  expect(seen.broadcasts).toHaveLength(0)
})

test('malformed ids and JSON are refused, so nothing odd reaches a database filter', async () => {
  for (const body of [
    roster({ channelId: '2222&kind=eq.x' }),
    roster({ guildId: 'abc' }),
    roster({ channelId: 22222222222 }),
    roster({ members: 'nope' }),
    roster({ members: [member({ id: 'not-a-snowflake' })] }),
  ]) {
    expect((await post(body)).status).toBe(400)
  }
  expect((await post('{not json')).status).toBe(400)
  expect(seen.lookups).toHaveLength(0)
})

test('member fields are cleaned: long names cut, odd avatars dropped, unknown fields gone', async () => {
  await post(
    roster({
      members: [
        member({ name: `A\u0000${'n'.repeat(200)}`, avatar: 'https://evil.example/x.png', extra: 'drop me', muted: 'yes' }),
        member({ id: '444444444444444444', avatar: 'javascript:alert(1)' }),
      ],
      recording: 'true',
    }),
  )
  const payload = seen.broadcasts[0].messages[0].payload
  expect(payload.recording).toBe(false)
  const [m1, m2] = payload.members as Record<string, unknown>[]
  expect((m1.name as string).length).toBe(MAX_NAME)
  expect(m1.name).not.toContain('\u0000')
  expect(m1.avatar).toBeUndefined()
  expect(m1).not.toHaveProperty('extra')
  expect(m1.muted).toBe(false)
  expect(m2.avatar).toBeUndefined()
})

const only = (ids: string) => ({ ...env, VOICE_ROSTER_CAMPAIGNS: ids })

test('with a campaign list set, only listed campaigns receive the roster', async () => {
  const res = await post(roster(), `Bearer ${SECRET}`, only(` ${CAMP_REC.toUpperCase()}, not-an-id `))
  expect(await res.json()).toEqual({ ok: true, campaigns: 1 })
  expect(seen.broadcasts[0].messages.map((m) => m.topic)).toEqual([`voice:${CAMP_REC}`])
  // The list also narrows the lookup, so other links can't fill the result limit.
  expect(seen.lookups).toHaveLength(2)
  expect(seen.lookups.every((u) => u.includes(`campaign_id=in.(${CAMP_REC})`))).toBe(true)
})

test('an unset or blank campaign list leaves every linked campaign receiving', async () => {
  for (const value of ['', '   ']) {
    const res = await post(roster(), `Bearer ${SECRET}`, only(value))
    expect(await res.json()).toEqual({ ok: true, campaigns: 2 })
  }
  expect(seen.lookups.some((u) => u.includes('campaign_id=in.'))).toBe(false)
})

test('a campaign list with no usable id is reported as a setup error', async () => {
  const res = await post(roster(), `Bearer ${SECRET}`, only('not-an-id'))
  expect(res.status).toBe(503)
  expect(seen.broadcasts).toHaveLength(0)
})

test('a channel linked only to unlisted campaigns is refused, not silently dropped', async () => {
  const res = await post(roster(), `Bearer ${SECRET}`, only('cccccccc-0000-4000-8000-000000000003'))
  expect(res.status).toBe(403)
  expect(seen.broadcasts).toHaveLength(0)

  liveRows = []
  recRows = []
  const none = await post(roster(), `Bearer ${SECRET}`, only('cccccccc-0000-4000-8000-000000000003'))
  expect(await none.json()).toEqual({ ok: true, campaigns: 0 })
})

test('a lookup or broadcast failure answers 502', async () => {
  globalThis.fetch = (async () => new Response('down', { status: 500 })) as typeof fetch
  expect((await post(roster())).status).toBe(502)
})
