// Cloudflare Pages Function: GET /api/discord-links?botId=<application id> (T-304)
//
// The voice channels the bot must watch: the verified links this bot made, plus
// the old-style links of the campaigns in VOICE_ROSTER_CAMPAIGNS (those go to
// every bot). Answers { channels: [{ guildId, channelId }] }, with no campaign
// ids: the bot doesn't need them.
//
// Auth and environment variables: see functions/_discord.ts.

import { authorize, json, oldLinkCampaigns, oldStyleLinks, rows, SNOWFLAKE, type Env } from '../_discord'

export const onRequestGet = async ({ request, env }: { request: Request; env: Env }): Promise<Response> => {
  const db = authorize(request, env)
  if (db instanceof Response) return db
  const botId = new URL(request.url).searchParams.get('botId') ?? ''
  if (!SNOWFLAKE.test(botId)) return json({ error: 'Invalid request.' }, 400)

  try {
    const [verified, old] = await Promise.all([
      rows(db, `discord_links?select=guild_id,channel_id&bot_id=eq.${botId}&order=created_at&limit=1000`),
      oldStyleLinks(db, oldLinkCampaigns(env.VOICE_ROSTER_CAMPAIGNS)),
    ])
    const channels = new Map<string, { guildId: string; channelId: string }>()
    for (const r of verified) {
      const guildId = String(r.guild_id)
      const channelId = String(r.channel_id)
      channels.set(`${guildId}/${channelId}`, { guildId, channelId })
    }
    for (const { guildId, channelId } of old) channels.set(`${guildId}/${channelId}`, { guildId, channelId })
    return json({ channels: [...channels.values()] })
  } catch {
    return json({ error: 'Could not look up the links.' }, 502)
  }
}
