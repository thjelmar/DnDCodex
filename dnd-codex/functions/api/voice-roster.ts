// Cloudflare Pages Function: POST /api/voice-roster
//
// The Discord voice bot (bot/index.js) posts the live roster of one voice channel
// here. This function finds the campaigns that are linked to that channel and
// broadcasts a cleaned copy of the roster to each campaign's PRIVATE Realtime
// topic "voice:<campaign uuid>" (security audit 2, N2). Migration 0054 lets only
// that campaign's members and owner join the topic, and no client can broadcast
// on it, so only this function can send a roster and only members can read it.
//
// A campaign is linked to a channel when either:
//   - it has a verified link there (discord_links, made by the bot's /link
//     command, T-304), or
//   - it has an old-style link there (a pasted channel link on its campaign
//     record or live session), it is listed in VOICE_ROSTER_CAMPAIGNS, and it
//     has no verified link yet.
//
// Required environment variables (Cloudflare -> Pages -> Settings -> Env vars):
//   SUPABASE_SERVICE_ROLE_KEY  - reads the links (bypasses RLS) and signs the broadcast
//   VOICE_ROSTER_SECRET        - shared secret; the bot sends it (below)
// Optional:
//   SUPABASE_URL               - defaults to the known project
//   VOICE_ROSTER_CAMPAIGNS     - campaign ids (comma or space separated) whose
//                                old-style links still count. Unset or blank: none.
//
// Auth: send the secret as `Authorization: Bearer <VOICE_ROSTER_SECRET>`.
// Body: { guildId, channelId, members: [{ id, name, avatar?, bot?, muted?,
//         deafened?, speaking? }], recording }

import {
  authorize,
  cleanText,
  json,
  oldLinkCampaigns,
  oldStyleLinks,
  readJson,
  rows,
  SNOWFLAKE,
  UUID,
  type Backend,
  type Env,
} from '../_discord'

/** Largest request body accepted, in bytes. A full roster is a few KB. */
export const MAX_BODY = 32 * 1024
/** Most members kept from one roster (Discord voice channels cap at 99). */
export const MAX_MEMBERS = 99
/** Longest display name kept, in characters. */
export const MAX_NAME = 64
/** Most campaigns one channel may broadcast to. */
export const MAX_CAMPAIGNS = 20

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

function cleanName(v: unknown): string {
  return cleanText(v, MAX_NAME) || 'Unknown'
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

/** The campaigns linked to this Discord channel, or null when the lookup fails. */
async function linkedCampaigns(
  db: Backend,
  guildId: string,
  channelId: string,
  listed: string[],
): Promise<string[] | null> {
  try {
    // Both ids are digits only (checked in cleanRoster), so safe in a filter.
    const [verified, old] = await Promise.all([
      rows(db, `discord_links?select=campaign_id&guild_id=eq.${guildId}&channel_id=eq.${channelId}&order=created_at&limit=${MAX_CAMPAIGNS}`),
      oldStyleLinks(db, listed, { guildId, channelId }),
    ])
    const ids = new Set<string>()
    for (const id of [...verified.map((r) => r.campaign_id), ...old.map((l) => l.campaignId)]) {
      if (typeof id === 'string' && UUID.test(id)) ids.add(id.toLowerCase())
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
  const db = authorize(request, env)
  if (db instanceof Response) return db
  const read = await readJson(request, MAX_BODY)
  if (read instanceof Response) return read
  const clean = cleanRoster(read.body)
  if (!clean) return json({ error: 'Invalid roster.' }, 400)

  const campaigns = await linkedCampaigns(db, clean.guildId, clean.roster.channelId, oldLinkCampaigns(env.VOICE_ROSTER_CAMPAIGNS))
  if (campaigns === null) return json({ error: 'Could not look up linked campaigns.' }, 502)
  // A channel no campaign links to is not an error: the bot keeps running quietly.
  if (campaigns.length === 0) return json({ ok: true, campaigns: 0 })

  try {
    const res = await fetch(`${db.base}/realtime/v1/api/broadcast`, {
      method: 'POST',
      headers: { ...db.headers, 'content-type': 'application/json' },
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
