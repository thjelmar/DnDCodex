// Shared by the Discord voice endpoints (/api/voice-roster, /api/discord-link,
// /api/discord-links). Not a route of its own. Only the voice bot calls those
// endpoints, with a shared secret. It holds no database key: these functions
// read and write for it with the service role (T-304).

export interface Env {
  SUPABASE_URL?: string
  SUPABASE_SERVICE_ROLE_KEY?: string
  VOICE_ROSTER_SECRET?: string
  VOICE_ROSTER_CAMPAIGNS?: string
}

const DEFAULT_SUPABASE_URL = 'https://hxdrkifgwrbqpcevvbit.supabase.co'

export const SNOWFLAKE = /^\d{5,25}$/
export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export function json(body: unknown, status = 200): Response {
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

export interface Backend {
  base: string
  key: string
  headers: Record<string, string>
}

/**
 * Check the bot's secret. Returns the database connection, or the refusal to
 * send back. With no secret configured, the endpoints stay dark.
 */
export function authorize(request: Request, env: Env): Backend | Response {
  const secret = env.VOICE_ROSTER_SECRET
  const key = env.SUPABASE_SERVICE_ROLE_KEY
  if (!secret || !key) return json({ error: 'Voice roster is not configured.' }, 503)
  const given = (request.headers.get('authorization') || '').replace(/^Bearer\s+/i, '').trim()
  if (!given || !safeEqual(given, secret)) return json({ error: 'Unauthorized.' }, 401)
  return {
    base: env.SUPABASE_URL || DEFAULT_SUPABASE_URL,
    key,
    headers: { apikey: key, authorization: `Bearer ${key}` },
  }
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

/** The request's JSON body, or the refusal to send back. */
export async function readJson(request: Request, max: number): Promise<{ body: unknown } | Response> {
  const declared = Number(request.headers.get('content-length') || '0')
  if (declared > max) return json({ error: 'Request too large.' }, 413)
  const text = await readCapped(request, max)
  if (text === null) return json({ error: 'Request too large.' }, 413)
  try {
    return { body: JSON.parse(text) }
  } catch {
    return json({ error: 'Invalid JSON.' }, 400)
  }
}

/** A name from Discord with control characters removed and the length capped. */
export function cleanText(v: unknown, max: number): string {
  if (typeof v !== 'string') return ''
  // eslint-disable-next-line no-control-regex
  return v.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, max)
}

/**
 * The campaigns whose old-style links still count (VOICE_ROSTER_CAMPAIGNS).
 * Unset, blank, or holding no campaign id: none.
 */
export function oldLinkCampaigns(value: string | undefined): string[] {
  return (value ?? '')
    .split(/[\s,]+/)
    .filter((id) => UUID.test(id))
    .map((id) => id.toLowerCase())
}

/** GET rows from the REST API. Throws when the read fails. */
export async function rows(db: Backend, query: string): Promise<Record<string, unknown>[]> {
  const res = await fetch(`${db.base}/rest/v1/${query}`, { headers: db.headers })
  if (!res.ok) throw new Error(`lookup failed: ${res.status}`)
  return (await res.json()) as Record<string, unknown>[]
}

export interface ChannelLink {
  campaignId: string
  guildId: string
  channelId: string
}

/**
 * Old-style links: the channel a DM pasted before verified links existed, kept
 * on the campaign record and the live session. The DM's browser can write both,
 * so they count only for listed campaigns, and only until a campaign has a
 * verified link. `channel` narrows the lookup to one channel.
 */
export async function oldStyleLinks(
  db: Backend,
  listed: string[],
  channel?: { guildId: string; channelId: string },
): Promise<ChannelLink[]> {
  if (listed.length === 0) return []
  // Listed ids are UUIDs and channel ids are digits, so both are safe in a filter.
  const narrow = `campaign_id=in.(${listed.join(',')})`
  const liveChannel = channel ? `&discord_voice=eq.${channel.guildId}/${channel.channelId}` : '&discord_voice=not.is.null'
  const recChannel = channel
    ? `&data->>discordGuildId=eq.${channel.guildId}&data->>discordVoiceChannelId=eq.${channel.channelId}`
    : '&data->>discordVoiceChannelId=not.is.null'
  const [live, records] = await Promise.all([
    rows(db, `live_sessions?select=campaign_id,discord_voice&${narrow}${liveChannel}`),
    rows(
      db,
      `records?select=campaign_id,guild:data->>discordGuildId,channel:data->>discordVoiceChannelId` +
        `&kind=eq.campaign&deleted=eq.false&${narrow}${recChannel}`,
    ),
  ])
  const found: ChannelLink[] = []
  const add = (id: unknown, guildId: unknown, channelId: unknown) => {
    if (typeof id !== 'string' || !listed.includes(id.toLowerCase())) return
    const g = channel ? channel.guildId : guildId
    const c = channel ? channel.channelId : channelId
    if (typeof g !== 'string' || typeof c !== 'string' || !SNOWFLAKE.test(g) || !SNOWFLAKE.test(c)) return
    found.push({ campaignId: id.toLowerCase(), guildId: g, channelId: c })
  }
  for (const r of live) {
    const [g, c] = typeof r.discord_voice === 'string' ? r.discord_voice.split('/') : []
    add(r.campaign_id, g, c)
  }
  for (const r of records) add(r.campaign_id, r.guild, r.channel)
  if (found.length === 0) return []

  const ids = [...new Set(found.map((l) => l.campaignId))]
  const verified = await rows(db, `discord_links?select=campaign_id&campaign_id=in.(${ids.join(',')})`)
  const replaced = new Set(verified.map((r) => String(r.campaign_id).toLowerCase()))
  return found.filter((l) => !replaced.has(l.campaignId))
}
