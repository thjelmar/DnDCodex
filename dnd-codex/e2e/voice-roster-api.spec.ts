import { test, expect } from '@playwright/test'
import { onRequestPost, MAX_BODY, MAX_MEMBERS, MAX_NAME } from '../functions/api/voice-roster'
import { onRequestPost as redeem, onRequestDelete as unlink } from '../functions/api/discord-link'
import { onRequestGet as watchList } from '../functions/api/discord-links'

// Security audit 2, N2: the voice bot posts its roster to POST /api/voice-roster with a
// shared secret, and the function broadcasts it server-side to each linked campaign's
// private "voice:<campaign id>" topic. These tests call the Pages Function directly with
// fetch stubbed, and record what it would read from and send to Supabase.

const SUPABASE = 'https://supabase.test'
const SECRET = 'voice-roster-test-secret'
const bare = { SUPABASE_URL: SUPABASE, SUPABASE_SERVICE_ROLE_KEY: 'service-role-test-key', VOICE_ROSTER_SECRET: SECRET }

const GUILD = '111111111111111111'
const CHANNEL = '222222222222222222'
const CAMP_LIVE = 'aaaaaaaa-0000-4000-8000-000000000001'
const CAMP_REC = 'bbbbbbbb-0000-4000-8000-000000000002'
const CAMP_NEW = 'cccccccc-0000-4000-8000-000000000003'
const BOT = '999999999999999999'
// Both old-style campaigns are listed, as the owner's setting is until they link.
const env = { ...bare, VOICE_ROSTER_CAMPAIGNS: `${CAMP_LIVE},${CAMP_REC}` }

interface Seen {
  lookups: string[]
  broadcasts: { messages: { topic: string; event: string; payload: Record<string, unknown>; private: boolean }[] }[]
  authHeaders: string[]
}

let realFetch: typeof fetch
let seen: Seen
let liveRows: unknown[]
let recRows: unknown[]
let linkRows: { campaign_id: string; guild_id: string; channel_id: string; bot_id: string }[]
let redeemed: unknown
let writes: { method: string; url: string; body: Record<string, unknown> | null }[]

test.beforeEach(() => {
  realFetch = globalThis.fetch
  seen = { lookups: [], broadcasts: [], authHeaders: [] }
  liveRows = [{ campaign_id: CAMP_LIVE, discord_voice: `${GUILD}/${CHANNEL}` }]
  recRows = [
    { campaign_id: CAMP_REC, guild: GUILD, channel: CHANNEL },
    { campaign_id: CAMP_LIVE, guild: GUILD, channel: CHANNEL },
  ]
  linkRows = []
  redeemed = 'Friday Heroes'
  writes = []
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input)
    const method = init?.method ?? 'GET'
    seen.authHeaders.push(new Headers(init?.headers).get('authorization') || '')
    const reply = (body: unknown) => new Response(JSON.stringify(body), { status: 200 })
    if (url === `${SUPABASE}/realtime/v1/api/broadcast`) {
      seen.broadcasts.push(JSON.parse(String(init?.body)))
      return new Response('', { status: 202 })
    }
    if (method !== 'GET') {
      writes.push({ method, url, body: init?.body ? JSON.parse(String(init.body)) : null })
      return reply(url.includes('/rpc/') ? redeemed : linkRows)
    }
    seen.lookups.push(url)
    // Stand in for the database's campaign filter.
    const wanted = /campaign_id=in\.\(([^)]*)\)/.exec(url)?.[1].split(',')
    const only = (list: unknown[]) =>
      wanted ? list.filter((r) => wanted.includes((r as { campaign_id: string }).campaign_id)) : list
    if (url.startsWith(`${SUPABASE}/rest/v1/live_sessions`)) return reply(only(liveRows))
    if (url.startsWith(`${SUPABASE}/rest/v1/records`)) return reply(only(recRows))
    if (url.startsWith(`${SUPABASE}/rest/v1/discord_links`)) {
      const q = new URL(url).searchParams
      const eq = (k: 'guild_id' | 'channel_id' | 'bot_id', v: string) => !q.get(k) || q.get(k) === `eq.${v}`
      return reply(only(linkRows).filter((r) => {
        const l = r as (typeof linkRows)[number]
        return eq('guild_id', l.guild_id) && eq('channel_id', l.channel_id) && eq('bot_id', l.bot_id)
      }))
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
  expect(seen.lookups.some((u) => u.includes(`discord_links?select=campaign_id&guild_id=eq.${GUILD}&channel_id=eq.${CHANNEL}`))).toBe(true)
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

const only = (ids: string) => ({ ...bare, VOICE_ROSTER_CAMPAIGNS: ids })
const topics = () => seen.broadcasts.flatMap((b) => b.messages.map((m) => m.topic)).sort()
const link = (campaign_id: string, channel_id = CHANNEL, bot_id = BOT) => ({ campaign_id, guild_id: GUILD, channel_id, bot_id })

test('with a campaign list set, only listed old-style links receive the roster', async () => {
  const res = await post(roster(), `Bearer ${SECRET}`, only(` ${CAMP_REC.toUpperCase()}, not-an-id `))
  expect(await res.json()).toEqual({ ok: true, campaigns: 1 })
  expect(topics()).toEqual([`voice:${CAMP_REC}`])
})

test('an unset, blank, or unusable campaign list lets no old-style link through', async () => {
  for (const value of ['', '   ', 'not-an-id']) {
    const res = await post(roster(), `Bearer ${SECRET}`, only(value))
    expect(await res.json(), `value=${value}`).toEqual({ ok: true, campaigns: 0 })
  }
  expect(seen.broadcasts).toHaveLength(0)
  expect(seen.lookups.some((u) => u.includes('live_sessions') || u.includes('records'))).toBe(false)
})

test('a verified link needs no list, and replaces the campaign\u2019s old-style link', async () => {
  linkRows = [link(CAMP_NEW), link(CAMP_LIVE, '555555555555555555')]
  const res = await post(roster())
  expect(res.status).toBe(200)
  // CAMP_LIVE now points at another channel, so its old link here no longer counts.
  expect(topics()).toEqual([`voice:${CAMP_REC}`, `voice:${CAMP_NEW}`].sort())
})

test('a lookup or broadcast failure answers 502', async () => {
  globalThis.fetch = (async () => new Response('down', { status: 500 })) as typeof fetch
  expect((await post(roster())).status).toBe(502)
})

// --- /api/discord-link and /api/discord-links (T-304) ----------------------

function send(fn: typeof redeem, method: string, body: unknown, auth = `Bearer ${SECRET}`) {
  const request = new Request('https://app.example.test/api/discord-link', {
    method,
    headers: { 'content-type': 'application/json', authorization: auth },
    body: JSON.stringify(body),
  })
  return fn({ request, env })
}
const redeemBody = (over: Record<string, unknown> = {}) => ({
  botId: BOT,
  code: 'k7mq-2f9t',
  guildId: GUILD,
  channelId: CHANNEL,
  guildName: 'Friday table',
  channelName: 'game-night',
  ...over,
})
const getList = (botId = BOT, auth = `Bearer ${SECRET}`, e: Record<string, string> = env) =>
  watchList({
    request: new Request(`https://app.example.test/api/discord-links?botId=${botId}`, { headers: { authorization: auth } }),
    env: e,
  })

test('a wrong secret is refused by every Discord endpoint before anything is read or written', async () => {
  expect((await send(redeem, 'POST', redeemBody(), 'Bearer nope')).status).toBe(401)
  expect((await send(unlink, 'DELETE', { botId: BOT, guildId: GUILD }, 'Bearer nope')).status).toBe(401)
  expect((await getList(BOT, 'Bearer nope')).status).toBe(401)
  expect(writes).toHaveLength(0)
  expect(seen.lookups).toHaveLength(0)
})

test('a code is hashed and redeemed, and the campaign name comes back', async () => {
  const res = await send(redeem, 'POST', redeemBody())
  expect(await res.json()).toEqual({ ok: true, campaign: 'Friday Heroes' })
  expect(writes).toHaveLength(1)
  expect(writes[0].url).toBe(`${SUPABASE}/rest/v1/rpc/redeem_discord_link_code`)
  const body = writes[0].body!
  // SHA-256 of "K7MQ2F9T": the typed code, upper case, without the dash.
  expect(body.p_code_hash).toMatch(/^[0-9a-f]{64}$/)
  expect(JSON.stringify(body)).not.toMatch(/k7mq/i)
  expect(body).toMatchObject({ p_guild_id: GUILD, p_channel_id: CHANNEL, p_channel_name: 'game-night', p_bot_id: BOT })
})

test('a wrong, used, or expired code answers 404; a badly formed one never reaches the database', async () => {
  redeemed = null
  expect((await send(redeem, 'POST', redeemBody())).status).toBe(404)
  writes = []
  for (const code of ['', 'short', 'K7MQ-2F90', 'K7MQ-2F9TT', 12345678]) {
    expect((await send(redeem, 'POST', redeemBody({ code }))).status, String(code)).toBe(404)
  }
  expect((await send(redeem, 'POST', redeemBody({ guildId: '1&x=y' }))).status).toBe(400)
  expect(writes).toHaveLength(0)
})

test('unlink removes only this bot\u2019s links, for a server or one channel', async () => {
  linkRows = [link(CAMP_NEW)]
  const all = await send(unlink, 'DELETE', { botId: BOT, guildId: GUILD })
  expect(await all.json()).toEqual({ ok: true, removed: 1 })
  await send(unlink, 'DELETE', { botId: BOT, guildId: GUILD, channelId: CHANNEL })
  expect(writes.map((w) => w.url)).toEqual([
    `${SUPABASE}/rest/v1/discord_links?bot_id=eq.${BOT}&guild_id=eq.${GUILD}`,
    `${SUPABASE}/rest/v1/discord_links?bot_id=eq.${BOT}&guild_id=eq.${GUILD}&channel_id=eq.${CHANNEL}`,
  ])
  expect((await send(unlink, 'DELETE', { botId: BOT, guildId: GUILD, channelId: 'x' })).status).toBe(400)
  expect((await send(unlink, 'DELETE', { guildId: GUILD })).status).toBe(400)
})

test('the watch list holds this bot\u2019s verified links and the listed old-style links', async () => {
  linkRows = [link(CAMP_NEW, '555555555555555555'), link(CAMP_NEW, '666666666666666666', '888888888888888888')]
  const res = await getList()
  expect(await res.json()).toEqual({
    channels: [
      { guildId: GUILD, channelId: '555555555555555555' },
      { guildId: GUILD, channelId: CHANNEL },
    ],
  })
  const bare2 = await getList(BOT, `Bearer ${SECRET}`, bare)
  expect(await bare2.json()).toEqual({ channels: [{ guildId: GUILD, channelId: '555555555555555555' }] })
  expect((await getList('nope')).status).toBe(400)
})
