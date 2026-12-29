// Cloudflare Pages Function: /api/discord-link (T-304)
//
// The voice bot calls this when a server manager runs /link or /unlink, and
// when the bot is removed from a server.
//
//   POST    { botId, code, guildId, channelId, guildName, channelName }
//           Redeems the DM's one-time code. 200 { ok, campaign: <name> }, or
//           404 for a wrong, used, or expired code. The code is used up only
//           when the link is saved (migration 0066).
//   DELETE  { botId, guildId, channelId? }
//           Removes this bot's links for a server, or for one channel in it.
//           200 { ok, removed: <count> }
//
// Auth and environment variables: see functions/_discord.ts.

import { authorize, cleanText, json, readJson, SNOWFLAKE, type Env } from '../_discord'

const MAX_BODY = 4 * 1024
/** Eight characters, none of them look-alikes (no 0, O, 1, I). */
const CODE = /^[2-9A-HJ-NP-Z]{8}$/

type Context = { request: Request; env: Env }

const isId = (v: unknown): v is string => typeof v === 'string' && SNOWFLAKE.test(v)

/** A code as typed ("k7mq-2f9t"), reduced to what was hashed. */
export function normalizeCode(v: unknown): string {
  return typeof v === 'string' ? v.toUpperCase().replace(/[^A-Z0-9]/g, '') : ''
}

async function sha256Hex(text: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

export const onRequestPost = async ({ request, env }: Context): Promise<Response> => {
  const db = authorize(request, env)
  if (db instanceof Response) return db
  const read = await readJson(request, MAX_BODY)
  if (read instanceof Response) return read
  const b = (read.body ?? {}) as Record<string, unknown>
  if (!isId(b.botId) || !isId(b.guildId) || !isId(b.channelId)) return json({ error: 'Invalid request.' }, 400)
  const code = normalizeCode(b.code)
  const badCode = () => json({ error: 'Unknown or expired code.' }, 404)
  if (!CODE.test(code)) return badCode()

  try {
    const res = await fetch(`${db.base}/rest/v1/rpc/redeem_discord_link_code`, {
      method: 'POST',
      headers: { ...db.headers, 'content-type': 'application/json' },
      body: JSON.stringify({
        p_code_hash: await sha256Hex(code),
        p_guild_id: b.guildId,
        p_channel_id: b.channelId,
        p_guild_name: cleanText(b.guildName, 100),
        p_channel_name: cleanText(b.channelName, 100),
        p_bot_id: b.botId,
      }),
    })
    if (!res.ok) return json({ error: 'Could not save the link.' }, 502)
    const campaign = (await res.json()) as unknown
    if (typeof campaign !== 'string') return badCode()
    return json({ ok: true, campaign })
  } catch {
    return json({ error: 'Could not save the link.' }, 502)
  }
}

export const onRequestDelete = async ({ request, env }: Context): Promise<Response> => {
  const db = authorize(request, env)
  if (db instanceof Response) return db
  const read = await readJson(request, MAX_BODY)
  if (read instanceof Response) return read
  const b = (read.body ?? {}) as Record<string, unknown>
  if (!isId(b.botId) || !isId(b.guildId) || (b.channelId !== undefined && !isId(b.channelId))) {
    return json({ error: 'Invalid request.' }, 400)
  }
  const one = b.channelId ? `&channel_id=eq.${b.channelId}` : ''
  try {
    const res = await fetch(`${db.base}/rest/v1/discord_links?bot_id=eq.${b.botId}&guild_id=eq.${b.guildId}${one}`, {
      method: 'DELETE',
      headers: { ...db.headers, prefer: 'return=representation' },
    })
    if (!res.ok) return json({ error: 'Could not remove the links.' }, 502)
    return json({ ok: true, removed: ((await res.json()) as unknown[]).length })
  } catch {
    return json({ error: 'Could not remove the links.' }, 502)
  }
}
