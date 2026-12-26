// Cloudflare Pages Function: POST /api/voice-roster
//
// The Discord voice bot (bot/index.js) posts the live roster of its voice channel
// here. This function checks the bot's shared secret, finds the campaigns that are
// linked to that Discord channel, and broadcasts a cleaned copy of the roster to
// each campaign's PRIVATE Realtime topic "voice:<campaign uuid>" (security audit
// 2, N2). Migration 0054 lets only that campaign's members and owner join the
// topic, and no client can broadcast on it, so only this function can send a
// roster and only members can read it.
//
// A campaign is linked to a channel when either:
//   - its live session forwards the channel (live_sessions.discord_voice =
//     "<guildId>/<channelId>"), or
//   - the DM linked the channel in the campaign's settings (the synced campaign
//     record's discordGuildId + discordVoiceChannelId).
//
// Required environment variables (Cloudflare -> Pages -> Settings -> Env vars):
//   SUPABASE_SERVICE_ROLE_KEY  - reads the links (bypasses RLS) and signs the broadcast
//   VOICE_ROSTER_SECRET        - shared secret; the bot sends it (below)
// Optional:
//   SUPABASE_URL               - defaults to the known project
//   VOICE_ROSTER_CAMPAIGNS     - campaign ids (comma or space separated) that may
//                                receive the roster. Unset or blank: every linked
//                                campaign receives it, so set this in Production.
//
// Auth: send the secret as `Authorization: Bearer <VOICE_ROSTER_SECRET>`.
// Body: { guildId, channelId, members: [{ id, name, avatar?, bot?, muted?,
//         deafened?, speaking? }], recording }

interface Env {
  SUPABASE_URL?: string
  SUPABASE_SERVICE_ROLE_KEY?: string
  VOICE_ROSTER_SECRET?: string
  VOICE_ROSTER_CAMPAIGNS?: string
}

const DEFAULT_SUPABASE_URL = 'https://hxdrkifgwrbqpcevvbit.supabase.co'

/** Largest request body accepted, in bytes. A full roster is a few KB. */
export const MAX_BODY = 32 * 1024
/** Most members kept from one roster (Discord voice channels cap at 99). */
export const MAX_MEMBERS = 99
/** Longest display name kept, in characters. */
export const MAX_NAME = 64
/** Most campaigns one channel may broadcast to. */
export const MAX_CAMPAIGNS = 20

const SNOWFLAKE = /^\d{5,25}$/
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const AVATAR_HOSTS = ['cdn.discordapp.com', 'media.discordapp.net']

export interface VoiceMemberOut {
  id: string
  name: string
  avatar?: string
  bot: boolean
  muted: boolean
  deafened: boolean
  speaking: boolean
}

export interface VoiceRosterOut {
  channelId: string
  members: VoiceMemberOut[]
  recording: boolean
  updatedAt: string
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', 'cache-control': 'no-store' },
  })
}

/** Compare two strings in time that doesn't depend on where they differ. */
function safeEqual(a: string, b: string): boolean {
  const enc = new TextEncoder()
  const x = enc.encode(a)
  const y = enc.encode(b)
  let diff = x.length ^ y.length
  for (let i = 0; i < Math.max(x.length, y.length); i++) diff |= (x[i] ?? 0) ^ (y[i] ?? 0)
  return diff === 0
}

/** Read the body as text, giving up (null) once it passes `max` bytes. */
async function readCapped(request: Request, max: number): Promise<string | null> {
  if (!request.body) return ''
  const reader = request.body.getReader()
  const chunks: Uint8Array[] = []
  let total = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    total += value.byteLength
    if (total > max) {
      await reader.cancel().catch(() => {})
      return null
    }
    chunks.push(value)
  }
  const bytes = new Uint8Array(total)
  let at = 0
  for (const c of chunks) {
    bytes.set(c, at)
    at += c.byteLength
  }
  return new TextDecoder().decode(bytes)
}

function cleanName(v: unknown): string {
  if (typeof v !== 'string') return 'Unknown'
  // eslint-disable-next-line no-control-regex
  const s = v.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, MAX_NAME)
  return s || 'Unknown'
}

/** Keep an avatar only when it's an https URL on Discord's own CDN. */
function cleanAvatar(v: unknown): string | undefined {
  if (typeof v !== 'string' || v.length > 512) return undefined
  try {
    const u = new URL(v)
    return u.protocol === 'https:' && AVATAR_HOSTS.includes(u.hostname) ? u.toString() : undefined
  } catch {
    return undefined
  }
}

/**
 * Validate and rebuild the roster from the bot's body. Only known fields of the
 * right type survive. Null when the ids are malformed or the shape is wrong.
 */
export function cleanRoster(raw: unknown): { guildId: string; roster: VoiceRosterOut } | null {
  if (!raw || typeof raw !== 'object') return null
  const b = raw as Record<string, unknown>
  if (typeof b.guildId !== 'string' || !SNOWFLAKE.test(b.guildId)) return null
  if (typeof b.channelId !== 'string' || !SNOWFLAKE.test(b.channelId)) return null
  if (!Array.isArray(b.members) || b.members.length > MAX_MEMBERS) return null
  const members: VoiceMemberOut[] = []
  for (const m of b.members) {
    if (!m || typeof m !== 'object') return null
    const r = m as Record<string, unknown>
    if (typeof r.id !== 'string' || !SNOWFLAKE.test(r.id)) return null
    members.push({
      id: r.id,
      name: cleanName(r.name),
      avatar: cleanAvatar(r.avatar),
      bot: r.bot === true,
      muted: r.muted === true,
      deafened: r.deafened === true,
      speaking: r.speaking === true,
    })
  }
  return {
    guildId: b.guildId,
    roster: { channelId: b.channelId, members, recording: b.recording === true, updatedAt: new Date().toISOString() },
  }
}

/** The configured campaign list, or null when none is set (no restriction). */
function allowedCampaigns(value: string | undefined): string[] | null {
  const raw = value?.trim()
  if (!raw) return null
  return raw.split(/[\s,]+/).filter((id) => UUID.test(id)).map((id) => id.toLowerCase())
}

/**
 * The campaigns linked to this Discord channel, read with the service role.
 * `allowed` (non-empty, or null for all) limits which ones are returned.
 */
async function linkedCampaigns(
  base: string,
  key: string,
  guildId: string,
  channelId: string,
  allowed: string[] | null,
): Promise<string[] | null> {
  const headers = { apikey: key, authorization: `Bearer ${key}` }
  // Both ids are digits only (checked in cleanRoster) and allowed ids are UUIDs, so
  // all are safe in a filter.
  const narrow = allowed ? `&campaign_id=in.(${allowed.join(',')})` : ''
  const liveUrl = `${base}/rest/v1/live_sessions?select=campaign_id&discord_voice=eq.${guildId}/${channelId}${narrow}&limit=${MAX_CAMPAIGNS}`
  const recUrl =
    `${base}/rest/v1/records?select=campaign_id&kind=eq.campaign&deleted=eq.false` +
    `&data->>discordGuildId=eq.${guildId}&data->>discordVoiceChannelId=eq.${channelId}${narrow}&limit=${MAX_CAMPAIGNS}`
  try {
    const [live, rec] = await Promise.all([fetch(liveUrl, { headers }), fetch(recUrl, { headers })])
    if (!live.ok || !rec.ok) return null
    const rows = [...((await live.json()) as unknown[]), ...((await rec.json()) as unknown[])]
    const ids = new Set<string>()
    for (const row of rows) {
      const id = (row as { campaign_id?: unknown })?.campaign_id
      if (typeof id !== 'string' || !UUID.test(id)) continue
      if (!allowed || allowed.includes(id.toLowerCase())) ids.add(id.toLowerCase())
    }
    return [...ids].slice(0, MAX_CAMPAIGNS)
  } catch {
    return null
  }
}

export const onRequestPost: (context: { request: Request; env: Env }) => Promise<Response> = async ({
  request,
  env,
}) => {
  const secret = env.VOICE_ROSTER_SECRET
  const key = env.SUPABASE_SERVICE_ROLE_KEY
  // Deploys dark: with no secret configured, nothing can post.
  if (!secret || !key) return json({ error: 'Voice roster is not configured.' }, 503)

  const given = (request.headers.get('authorization') || '').replace(/^Bearer\s+/i, '').trim()
  if (!given || !safeEqual(given, secret)) return json({ error: 'Unauthorized.' }, 401)

  const declared = Number(request.headers.get('content-length') || '0')
  if (declared > MAX_BODY) return json({ error: 'Roster too large.' }, 413)
  const text = await readCapped(request, MAX_BODY)
  if (text === null) return json({ error: 'Roster too large.' }, 413)

  let parsed: unknown
  try {
    parsed = JSON.parse(text)
  } catch {
    return json({ error: 'Invalid JSON.' }, 400)
  }
  const clean = cleanRoster(parsed)
  if (!clean) return json({ error: 'Invalid roster.' }, 400)

  const base = env.SUPABASE_URL || DEFAULT_SUPABASE_URL
  const allowed = allowedCampaigns(env.VOICE_ROSTER_CAMPAIGNS)
  // A list with nothing usable in it is a typo: say so instead of going quiet.
  if (allowed?.length === 0) return json({ error: 'VOICE_ROSTER_CAMPAIGNS holds no campaign id.' }, 503)
  const campaigns = await linkedCampaigns(base, key, clean.guildId, clean.roster.channelId, allowed)
  if (campaigns === null) return json({ error: 'Could not look up linked campaigns.' }, 502)
  // Linked, but none listed: probably a wrong id in the setting. The bot logs the 403.
  if (allowed && campaigns.length === 0) {
    const linked = await linkedCampaigns(base, key, clean.guildId, clean.roster.channelId, null)
    if (linked?.length) return json({ error: 'No linked campaign is in VOICE_ROSTER_CAMPAIGNS.' }, 403)
  }
  // A channel no campaign links to is not an error: the bot keeps running quietly.
  if (campaigns.length === 0) return json({ ok: true, campaigns: 0 })

  try {
    const res = await fetch(`${base}/realtime/v1/api/broadcast`, {
      method: 'POST',
      headers: { apikey: key, authorization: `Bearer ${key}`, 'content-type': 'application/json' },
      body: JSON.stringify({
        messages: campaigns.map((id) => ({ topic: `voice:${id}`, event: 'voice', payload: clean.roster, private: true })),
      }),
    })
    if (!res.ok) return json({ error: 'Broadcast failed.' }, 502)
  } catch {
    return json({ error: 'Broadcast failed.' }, 502)
  }
  return json({ ok: true, campaigns: campaigns.length })
}
