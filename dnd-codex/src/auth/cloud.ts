import { supabase } from '../lib/supabase'
import { isDemo } from '../lib/demo'
import { demoPlayer, getDemoLive, isDemoCloud } from '../lib/demoLive'
import type { RevealedEntity } from '../lib/reveal'
import type { ExternalLink, WorldPin } from '../db/types'
import { db } from '../db/db'
import { generateJoinCode } from '../lib/joinCode'
import { LINKS_KIND, linksSnapshot, linksFromSnapshot } from '../lib/sharedLinks'
import {
  toAppNotification,
  type AppNotification,
  type NotificationRow,
  type NotificationType,
} from '../lib/notificationRow'

// The demo runs on a throwaway local DB and must never reach Supabase. These
// cloud writers bypass the repo's own demo guard (blockDemoWrite), so each
// mutating call short-circuits in the demo. Silent so background/teardown paths
// (e.g. ending a live session on unmount) don't raise a toast.
function demoSkipsCloud(): boolean {
  return isDemo()
}

// Cloud-side helpers for Phase 2: registering a DM's campaign for sharing,
// generating/reading its join code, and letting a player join by code. These
// are thin wrappers over Supabase; all access rules live in the DB (RLS).

/**
 * Registers a DM's campaign in the cloud (idempotent) and ensures the DM is a
 * member, returning the join code players use to link their accounts.
 */
export async function enableCampaignSharing(
  campaign: { id: string; name: string },
  ownerId: string,
): Promise<string> {
  if (demoSkipsCloud()) return campaign.id
  if (!supabase) throw new Error('Not signed in')

  const existing = await supabase.from('campaigns').select('join_code').eq('id', campaign.id).maybeSingle()
  let joinCode = existing.data?.join_code as string | undefined

  if (!joinCode) {
    joinCode = generateJoinCode()
    if (existing.data) {
      // Phase 3 sync already created the campaign row, so INSERT would 409 on the
      // existing primary key. Just set the join code on the existing row.
      const { error } = await supabase
        .from('campaigns')
        .update({ join_code: joinCode })
        .eq('id', campaign.id)
      if (error) throw error
    } else {
      const { error } = await supabase
        .from('campaigns')
        .insert({ id: campaign.id, owner_id: ownerId, name: campaign.name, join_code: joinCode })
      if (error) throw error
    }
  }
  // Make sure the DM is recorded as a member. ignoreDuplicates avoids an RLS
  // UPDATE (which members have no policy for) if the row already exists.
  await supabase
    .from('campaign_members')
    .upsert(
      { campaign_id: campaign.id, user_id: ownerId, role: 'dm' },
      { onConflict: 'campaign_id,user_id', ignoreDuplicates: true },
    )

  return joinCode
}

/** A campaign's join code and owner, or nulls if it hasn't been registered yet. */
export async function getCampaignInvite(
  campaignId: string,
): Promise<{ code: string | null; ownerId: string | null }> {
  if (!supabase || demoSkipsCloud()) return { code: null, ownerId: null }
  const { data } = await supabase.from('campaigns').select('join_code, owner_id').eq('id', campaignId).maybeSingle()
  return { code: (data?.join_code as string) ?? null, ownerId: (data?.owner_id as string) ?? null }
}

/** The join code for a campaign, or null if it hasn't been registered yet. */
export async function getCampaignJoinCode(campaignId: string): Promise<string | null> {
  return (await getCampaignInvite(campaignId)).code
}

/**
 * Gives a campaign a new join code, so the old code and invite links stop working.
 * Members stay. Only the owner may (RLS); anyone else's update matches no row,
 * which is why the changed row is read back.
 */
export async function replaceJoinCode(campaignId: string): Promise<string> {
  if (demoSkipsCloud()) return campaignId
  if (!supabase) throw new Error('Not signed in')
  for (let attempt = 0; ; attempt++) {
    const code = generateJoinCode()
    const { data, error } = await supabase
      .from('campaigns')
      .update({ join_code: code })
      .eq('id', campaignId)
      .select('join_code')
    // 23505: another campaign already has this code. Try another one.
    if (error?.code === '23505' && attempt < 2) continue
    if (error || !data?.length) throw new Error('Couldn’t make a new invite code.')
    return code
  }
}

/** Removes a player from a campaign. Their own characters and notes aren't touched. */
export async function removeCampaignMember(campaignId: string, userId: string): Promise<void> {
  if (demoSkipsCloud()) return
  if (!supabase) throw new Error('Not signed in')
  // A delete that RLS refuses succeeds with no rows, so read the deleted row back.
  const { data, error } = await supabase
    .from('campaign_members')
    .delete()
    .eq('campaign_id', campaignId)
    .eq('user_id', userId)
    .neq('role', 'dm')
    .select('user_id')
  if (error || !data?.length) throw new Error('Couldn’t remove that player.')
}

/**
 * The ids of the campaigns this account belongs to, or null when that can't be
 * known (offline, a failed read, a lapsed session). Null is never "none".
 */
export async function getMyCampaignIds(userId: string): Promise<Set<string> | null> {
  if (!supabase || demoSkipsCloud()) return null
  // Without a live session the read runs as a visitor and returns nothing, with no error.
  const { data: auth } = await supabase.auth.getSession()
  if (auth.session?.user.id !== userId) return null
  const { data, error } = await supabase.from('campaign_members').select('campaign_id').eq('user_id', userId)
  if (error || !data) return null
  return new Set(data.map((r) => r.campaign_id as string))
}

/** Joins a campaign by its code. Returns the campaign id + name on success. */
export async function joinCampaignByCode(code: string): Promise<{ campaignId: string; name: string }> {
  if (!supabase) throw new Error('Not signed in')
  const { data: campaignId, error } = await supabase.rpc('join_campaign', { code })
  if (error) throw new Error(error.message || 'Could not join — check the code.')
  const info = await supabase.from('campaigns').select('name').eq('id', campaignId).maybeSingle()
  return { campaignId: campaignId as string, name: (info.data?.name as string) ?? 'the campaign' }
}

export interface CampaignPreview {
  name: string
  dmName: string
}

/**
 * Looks up a campaign by its join code without joining — the campaign name and
 * DM name to show in the "Join X, run by Y?" confirmation before committing.
 * Returns null for an unknown code so the caller can say so. Requires sign-in
 * (the RPC is granted to authenticated only).
 */
export async function previewCampaignByCode(code: string): Promise<CampaignPreview | null> {
  if (!supabase) throw new Error('Not signed in')
  const { data, error } = await supabase.rpc('preview_campaign', { code: code.trim() })
  if (error) throw new Error(error.message || 'Could not look up that invite.')
  // The RPC returns a set; a valid code yields exactly one row.
  const row = (Array.isArray(data) ? data[0] : data) as { name: string; dm_name: string | null } | undefined
  if (!row) return null
  return { name: row.name, dmName: row.dm_name || 'your DM' }
}

export interface Member {
  userId: string
  role: string
  displayName: string
  avatarUrl: string | null
  /** The member's chosen battle-map color (#rrggbb), or null if unset. */
  color: string | null
  /** When this member joined (ISO timestamp). */
  joinedAt: string
}

/** The members of a campaign (with profile display names), for the DM to pick
 *  share recipients. */
export async function getCampaignMembers(campaignId: string): Promise<Member[]> {
  if (!supabase || demoSkipsCloud()) return []
  const query = (cols: string) =>
    supabase!.from('campaign_members').select(cols).eq('campaign_id', campaignId)
  let { data, error } = await query('user_id, role, color, joined_at, profiles ( display_name, avatar_url )')
  // Before migration 0016 there's no `color` column; fall back without it.
  if (error) ({ data, error } = await query('user_id, role, joined_at, profiles ( display_name, avatar_url )'))
  if (error || !data) return []
  return (data as unknown as Record<string, unknown>[]).map((r) => {
    const p = (Array.isArray(r.profiles) ? r.profiles[0] : r.profiles) as
      | { display_name: string | null; avatar_url: string | null }
      | undefined
    return {
      userId: r.user_id as string,
      role: r.role as string,
      displayName: p?.display_name || 'Player',
      avatarUrl: p?.avatar_url ?? null,
      color: (r.color as string) ?? null,
      joinedAt: (r.joined_at as string) ?? '',
    }
  })
}

/** The current user's own battle-map color in a campaign (null if unset). */
export async function getMyColor(campaignId: string, userId: string): Promise<string | null> {
  if (isDemoCloud(campaignId)) return getDemoLive().myColor
  if (!supabase || demoSkipsCloud()) return null
  const { data } = await supabase
    .from('campaign_members')
    .select('color')
    .eq('campaign_id', campaignId)
    .eq('user_id', userId)
    .maybeSingle()
  return (data?.color as string) ?? null
}

/** Set the current user's battle-map color (only their own; see 0016). */
export async function setMyColor(campaignId: string, color: string | null): Promise<void> {
  if (isDemoCloud(campaignId)) return demoPlayer.setColor(color)
  if (!supabase) throw new Error('Not signed in.')
  const { error } = await supabase.rpc('set_my_color', { cid: campaignId, new_color: color })
  if (error) throw new Error(error.message)
}

// --- Shared gallery (Phase 3b) ---------------------------------------------
// A live album: the DM upserts images the whole campaign can read; un-sharing
// deletes the cloud row so it disappears from every player instantly. Unlike
// the inbox, nothing is imported — players read `shared_images` directly (RLS
// restricts it to campaign members).

/** How a shared image is surfaced to players: the passive gallery album (also
 *  covers entity portraits), a deliberate handout the DM hands over, or the
 *  backdrop of a shared world map (kept out of the gallery/handout surfaces). */
export type SharedImageKind = 'gallery' | 'handout' | 'worldmap'

export interface SharedImage {
  id: string
  dataUrl: string
  caption: string | null
  width: number | null
  height: number | null
  kind: SharedImageKind
  /** The session a handout was given in (set when shown during a live session). */
  sessionId: string | null
  sessionTitle: string | null
  sessionDate: string | null
  createdAt: string
}

/** Share (or update) an image so every campaign member sees it live. `kind`
 *  distinguishes gallery/portrait images from handouts (defaults to gallery so
 *  existing callers — the gallery and entity portraits — are unchanged).
 *  `session` tags a handout with the session it was given in (else null). */
export async function shareImageToCampaign(
  campaignId: string,
  img: { id: string; dataUrl: string; caption?: string; width?: number; height?: number },
  kind: SharedImageKind = 'gallery',
  session?: { id?: string | null; title?: string | null; date?: string | null } | null,
): Promise<void> {
  if (demoSkipsCloud()) return
  if (!supabase) throw new Error('Not signed in.')
  const { error } = await supabase.from('shared_images').upsert(
    {
      id: img.id,
      campaign_id: campaignId,
      data_url: img.dataUrl,
      caption: img.caption ?? null,
      width: img.width ?? null,
      height: img.height ?? null,
      kind,
      session_id: session?.id ?? null,
      session_title: session?.title ?? null,
      session_date: session?.date ?? null,
    },
    { onConflict: 'id' },
  )
  if (error) throw new Error(error.message)
}

/** Stop sharing an image — removes it from every player's view immediately. */
export async function unshareImageFromCampaign(imageId: string): Promise<void> {
  if (demoSkipsCloud()) return
  if (!supabase) return
  const { error } = await supabase.from('shared_images').delete().eq('id', imageId)
  if (error) throw new Error(error.message)
}

/** The live shared gallery for a campaign the current user belongs to. */
export async function getSharedImages(cloudCampaignId: string): Promise<SharedImage[]> {
  if (isDemoCloud(cloudCampaignId)) return getDemoLive().handouts
  if (!supabase || demoSkipsCloud()) return []
  const { data, error } = await supabase
    .from('shared_images')
    .select('id, data_url, caption, width, height, kind, session_id, session_title, session_date, created_at')
    .eq('campaign_id', cloudCampaignId)
    .order('created_at', { ascending: false })
  if (error || !data) return []
  return data.map((r) => ({
    id: r.id as string,
    dataUrl: r.data_url as string,
    caption: (r.caption as string) ?? null,
    width: (r.width as number) ?? null,
    height: (r.height as number) ?? null,
    kind: (((r.kind as string) === 'handout' || (r.kind as string) === 'worldmap') ? (r.kind as string) : 'gallery') as SharedImageKind,
    sessionId: (r.session_id as string) ?? null,
    sessionTitle: (r.session_title as string) ?? null,
    sessionDate: (r.session_date as string) ?? null,
    createdAt: r.created_at as string,
  }))
}

// --- Shared world map (T-6) ------------------------------------------------
// One read-only world map per campaign. Pins + meta live in `shared_world_maps`;
// the map picture rides `shared_images` with kind 'worldmap'. Un-sharing deletes
// both so it vanishes from every player instantly.

export interface SharedWorldMap {
  name: string | null
  imageId: string | null
  width: number | null
  height: number | null
  pins: WorldPin[]
  /** Detail maps below the root, at any depth (T-94). */
  detailMaps: SharedDetailMap[]
}

/** One detail map in a shared world map. Its picture rides `shared_images`. */
export interface SharedDetailMap {
  id: string
  parentMapId: string | null
  name: string
  imageId: string | null
  width: number
  height: number
  pins: WorldPin[]
}

/** Share (or re-push) the campaign's world map so members read it live. */
export async function shareWorldMap(
  campaignId: string,
  map: { name: string; imageId: string | null; width: number; height: number; pins: WorldPin[]; detailMaps?: SharedDetailMap[] },
): Promise<void> {
  if (demoSkipsCloud()) return
  if (!supabase) throw new Error('Not signed in.')
  const { error } = await supabase.from('shared_world_maps').upsert(
    {
      campaign_id: campaignId,
      name: map.name,
      image_id: map.imageId,
      width: map.width,
      height: map.height,
      pins: map.pins,
      detail_maps: map.detailMaps ?? [],
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'campaign_id' },
  )
  if (error) throw new Error(error.message)
}

/** Stop sharing the world map — removes it from every player's view at once. */
export async function unshareWorldMap(campaignId: string): Promise<void> {
  if (demoSkipsCloud()) return
  if (!supabase) return
  const { error } = await supabase.from('shared_world_maps').delete().eq('campaign_id', campaignId)
  if (error) throw new Error(error.message)
}

/** The shared world map for a campaign the current user belongs to, or null. */
export async function getSharedWorldMap(cloudCampaignId: string): Promise<SharedWorldMap | null> {
  if (!supabase || demoSkipsCloud()) return null
  const { data, error } = await supabase
    .from('shared_world_maps')
    .select('name, image_id, width, height, pins, detail_maps')
    .eq('campaign_id', cloudCampaignId)
    .maybeSingle()
  if (error || !data) return null
  return {
    name: (data.name as string) ?? null,
    imageId: (data.image_id as string) ?? null,
    width: (data.width as number) ?? null,
    height: (data.height as number) ?? null,
    pins: (Array.isArray(data.pins) ? data.pins : []) as WorldPin[],
    detailMaps: (Array.isArray(data.detail_maps) ? data.detail_maps : []) as SharedDetailMap[],
  }
}

// --- Live session ----------------------------------------------------------
// A single row per campaign, present only while the DM has an active live
// session (from Run mode's "Start live session"). Players read it to show a
// "Join session" prompt; ending the session deletes the row.

export interface LiveSession {
  campaignId: string
  sessionId: string | null
  title: string
  sessionDate: string
  startedAt: string
  /** The campaign's Discord voice channel as "guildId/channelId", so players
   *  can show the Join-voice button and live roster during the session. Null
   *  when the DM hasn't linked a channel. */
  discordVoice: string | null
}

/** Start (or refresh) the live session for a campaign — DM only. */
export async function startLiveSession(
  campaignId: string,
  s: { sessionId?: string | null; title?: string; sessionDate?: string; discordVoice?: string | null },
): Promise<void> {
  if (demoSkipsCloud()) return
  if (!supabase) throw new Error('Not signed in.')
  const { error } = await supabase.from('live_sessions').upsert(
    {
      campaign_id: campaignId,
      session_id: s.sessionId ?? null,
      title: s.title ?? '',
      session_date: s.sessionDate ?? '',
      discord_voice: s.discordVoice ?? null,
      started_at: new Date().toISOString(),
    },
    { onConflict: 'campaign_id' },
  )
  if (error) throw new Error(error.message)
}

/** End the live session — removes the row so players can no longer join. */
export async function endLiveSession(campaignId: string): Promise<void> {
  if (demoSkipsCloud()) return
  if (!supabase) return
  const { error } = await supabase.from('live_sessions').delete().eq('campaign_id', campaignId)
  if (error) throw new Error(error.message)
}

/** The current live session for a campaign the user belongs to, or null.
 *  Demo never reaches Supabase, so it resolves to null (no live session).
 *  A failed read also resolves to null; use readLiveSession to tell them apart. */
export async function getLiveSession(cloudCampaignId: string): Promise<LiveSession | null> {
  return readLiveSession(cloudCampaignId).catch(() => null)
}

/** Like getLiveSession, but a failed read throws instead of looking like "no
 *  session", so a caller never mistakes a network blip for an ended session (T-177). */
export async function readLiveSession(cloudCampaignId: string): Promise<LiveSession | null> {
  if (!supabase || demoSkipsCloud()) return null
  const { data, error } = await supabase
    .from('live_sessions')
    .select('campaign_id, session_id, title, session_date, started_at, discord_voice')
    .eq('campaign_id', cloudCampaignId)
    .maybeSingle()
  if (error) throw new Error(error.message)
  if (!data) return null
  return {
    campaignId: data.campaign_id as string,
    sessionId: (data.session_id as string) ?? null,
    title: (data.title as string) ?? '',
    sessionDate: (data.session_date as string) ?? '',
    startedAt: data.started_at as string,
    discordVoice: (data.discord_voice as string) ?? null,
  }
}

// --- Discord voice link (T-304) --------------------------------------------
// A verified link is made only by the bot's /link command (migration 0066):
// the app asks for a one-time code, and a Discord server manager redeems it.

export interface DiscordLink {
  guildId: string
  channelId: string
  guildName: string
  channelName: string
}

/** The campaign's verified voice link, or null. Members and the owner can read
 *  it. Demo never reaches Supabase. A failed read throws. */
export async function readDiscordLink(cloudCampaignId: string): Promise<DiscordLink | null> {
  if (!supabase || demoSkipsCloud()) return null
  const { data, error } = await supabase
    .from('discord_links')
    .select('guild_id, channel_id, guild_name, channel_name')
    .eq('campaign_id', cloudCampaignId)
    .maybeSingle()
  if (error) throw new Error(error.message)
  if (!data) return null
  return {
    guildId: data.guild_id as string,
    channelId: data.channel_id as string,
    guildName: (data.guild_name as string) ?? '',
    channelName: (data.channel_name as string) ?? '',
  }
}

/** A new one-time link code (8 characters) — DM only. */
export async function createDiscordLinkCode(campaignId: string): Promise<string> {
  if (!supabase || demoSkipsCloud()) throw new Error('Not signed in.')
  const { data, error } = await supabase.rpc('create_discord_link_code', { cid: campaignId })
  if (error) throw new Error(error.message)
  return data as string
}

/** Remove the campaign's verified link — DM only. */
export async function deleteDiscordLink(campaignId: string): Promise<void> {
  if (!supabase || demoSkipsCloud()) return
  const { error } = await supabase.from('discord_links').delete().eq('campaign_id', campaignId)
  if (error) throw new Error(error.message)
}

/** Drop the old-style channel forwarded on the live session, so an unlink can't
 *  bring it back — DM only. */
export async function clearLiveSessionVoice(campaignId: string): Promise<void> {
  if (!supabase || demoSkipsCloud()) return
  const { error } = await supabase
    .from('live_sessions')
    .update({ discord_voice: null })
    .eq('campaign_id', campaignId)
    .not('discord_voice', 'is', null)
  if (error) throw new Error(error.message)
}

// --- Session schedule (next-session indicator) -----------------------------
// The DM publishes when the next session is; players read it live. Mirrors the
// live_sessions pattern: one row per campaign, owner-write / member-read.

export interface CloudSessionSchedule {
  nextSessionDate: string | null
  nextSessionTime: string | null
  rescheduledFrom: string | null
}

/** Publish (or update) the campaign's next-session schedule — DM only. */
export async function setSessionSchedule(
  campaignId: string,
  s: CloudSessionSchedule,
): Promise<void> {
  if (!supabase) throw new Error('Not signed in.')
  const { error } = await supabase.from('session_schedule').upsert(
    {
      campaign_id: campaignId,
      next_date: s.nextSessionDate || null,
      next_time: s.nextSessionTime || null,
      rescheduled_from: s.rescheduledFrom || null,
      // The saver's timezone, so the reminders tick can turn the naive wall-clock
      // next_time into an absolute instant (migration 0032). Best-effort.
      timezone: (() => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || null } catch { return null } })(),
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'campaign_id' },
  )
  if (error) throw new Error(error.message)
}

/** Clear the schedule — removes the row so players see nothing scheduled. */
export async function clearSessionSchedule(campaignId: string): Promise<void> {
  if (!supabase) return
  const { error } = await supabase.from('session_schedule').delete().eq('campaign_id', campaignId)
  if (error) throw new Error(error.message)
}

/** The campaign's calendar-subscription token (members read it to build their
 *  subscribe link), or null when the DM hasn't created one yet. */
export async function getCalendarToken(campaignId: string): Promise<string | null> {
  if (!supabase || demoSkipsCloud()) return null
  const { data } = await supabase
    .from('campaign_calendar_tokens')
    .select('token')
    .eq('campaign_id', campaignId)
    .maybeSingle()
  return (data?.token as string) ?? null
}

/** Ensure the campaign has a calendar token (DM only) and return it. */
export async function ensureCalendarToken(campaignId: string): Promise<string | null> {
  if (!supabase || demoSkipsCloud()) return null
  // Insert if missing; the token defaults server-side. Ignore the conflict when
  // it already exists, then read it back.
  await supabase
    .from('campaign_calendar_tokens')
    .upsert({ campaign_id: campaignId }, { onConflict: 'campaign_id', ignoreDuplicates: true })
  return getCalendarToken(campaignId)
}

/**
 * Gives the campaign a new calendar token, so links made with the old one stop
 * getting the schedule. Only the owner may (RLS).
 */
export async function replaceCalendarToken(campaignId: string): Promise<void> {
  if (demoSkipsCloud()) return
  if (!supabase) throw new Error('Not signed in')
  const { data, error } = await supabase
    .from('campaign_calendar_tokens')
    .upsert({ campaign_id: campaignId, token: crypto.randomUUID() }, { onConflict: 'campaign_id' })
    .select('token')
  if (error || !data?.length) throw new Error('Couldn’t make a new calendar link.')
}

/** The schedule for a campaign the user belongs to, or null when none is set. */
export async function getSessionSchedule(
  cloudCampaignId: string,
): Promise<CloudSessionSchedule | null> {
  if (!supabase || demoSkipsCloud()) return null
  const { data, error } = await supabase
    .from('session_schedule')
    .select('next_date, next_time, rescheduled_from')
    .eq('campaign_id', cloudCampaignId)
    .maybeSingle()
  if (error || !data) return null
  return {
    nextSessionDate: (data.next_date as string) ?? null,
    nextSessionTime: (data.next_time as string) ?? null,
    rescheduledFrom: (data.rescheduled_from as string) ?? null,
  }
}

// --- Session RSVPs (T-9) ----------------------------------------------------
// Each player records whether they're coming to the DM's scheduled session.
// Members read the whole list (DM tally + party view); a player writes only
// their own row. Each row is stamped with the session date it answers, so a
// reschedule (new date) leaves old answers behind and asks for fresh ones.

export type RsvpStatus = 'yes' | 'no' | 'maybe'

export interface SessionRsvp {
  userId: string
  status: RsvpStatus
  /** The session date this answer is for (ISO yyyy-mm-dd), or null. */
  sessionDate: string | null
  displayName: string
  avatarUrl: string | null
}

/** Record (or change) the current user's RSVP for a dated session. */
export async function setMyRsvp(
  campaignId: string,
  userId: string,
  status: RsvpStatus,
  sessionDate: string | null,
): Promise<void> {
  if (!supabase) throw new Error('Not signed in.')
  const { error } = await supabase.from('session_rsvps').upsert(
    {
      campaign_id: campaignId,
      user_id: userId,
      status,
      session_date: sessionDate || null,
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'campaign_id,user_id' },
  )
  if (error) throw new Error(error.message)
}

/** Clear the current user's RSVP (back to "no reply"). */
export async function clearMyRsvp(campaignId: string, userId: string): Promise<void> {
  if (!supabase) return
  const { error } = await supabase
    .from('session_rsvps')
    .delete()
    .eq('campaign_id', campaignId)
    .eq('user_id', userId)
  if (error) throw new Error(error.message)
}

/** Every member's RSVP for a campaign the current user belongs to. */
export async function getSessionRsvps(cloudCampaignId: string): Promise<SessionRsvp[]> {
  if (!supabase || demoSkipsCloud()) return []
  const { data, error } = await supabase
    .from('session_rsvps')
    .select('user_id, status, session_date, profiles ( display_name, avatar_url )')
    .eq('campaign_id', cloudCampaignId)
  if (error || !data) return []
  return (data as unknown as Record<string, unknown>[]).map((r) => {
    const p = (Array.isArray(r.profiles) ? r.profiles[0] : r.profiles) as
      | { display_name: string | null; avatar_url: string | null }
      | undefined
    return {
      userId: r.user_id as string,
      status: r.status as RsvpStatus,
      sessionDate: (r.session_date as string) ?? null,
      displayName: p?.display_name || 'Player',
      avatarUrl: p?.avatar_url ?? null,
    }
  })
}

// --- Session date poll / backup days (T-19 Phase 1) ------------------------
// When the primary date doesn't work for everyone, the DM floats candidate
// "backup" days, every member marks yes/maybe/no per day, and players can
// suggest a day for the DM to approve. Candidate days live in
// session_candidates ('approved' = DM backup, 'proposed' = player suggestion);
// per-day answers live in session_availability.

export interface SessionCandidate {
  /** ISO yyyy-mm-dd. */
  date: string
  status: 'approved' | 'proposed'
  /** The suggesting member's id (null for DM-added backups). */
  suggestedBy: string | null
  /** The suggesting member's display name (for the DM's pending-suggestions list). */
  suggesterName: string | null
}

export interface SessionAvailability {
  userId: string
  date: string
  status: RsvpStatus
  displayName: string
  avatarUrl: string | null
}

/** Every candidate day for a campaign the user belongs to (backups + suggestions). */
export async function getSessionCandidates(cloudCampaignId: string): Promise<SessionCandidate[]> {
  if (!supabase || demoSkipsCloud()) return []
  const { data, error } = await supabase
    .from('session_candidates')
    .select('date, status, suggested_by, profiles ( display_name )')
    .eq('campaign_id', cloudCampaignId)
    .order('date', { ascending: true })
  if (error || !data) return []
  return (data as unknown as Record<string, unknown>[]).map((r) => {
    const p = (Array.isArray(r.profiles) ? r.profiles[0] : r.profiles) as
      | { display_name: string | null }
      | undefined
    return {
      date: r.date as string,
      status: ((r.status as string) === 'proposed' ? 'proposed' : 'approved') as SessionCandidate['status'],
      suggestedBy: (r.suggested_by as string) ?? null,
      suggesterName: p?.display_name ?? null,
    }
  })
}

/** DM: add (or approve an existing suggestion into) a backup day. */
export async function addCandidateDay(campaignId: string, date: string): Promise<void> {
  if (!supabase) throw new Error('Not signed in.')
  const { error } = await supabase
    .from('session_candidates')
    .upsert({ campaign_id: campaignId, date, status: 'approved' }, { onConflict: 'campaign_id,date' })
  if (error) throw new Error(error.message)
}

/** DM: approve a player-suggested day in place (keeps who suggested it). */
export async function approveCandidateDay(campaignId: string, date: string): Promise<void> {
  if (!supabase) throw new Error('Not signed in.')
  const { error } = await supabase
    .from('session_candidates')
    .update({ status: 'approved' })
    .eq('campaign_id', campaignId)
    .eq('date', date)
  if (error) throw new Error(error.message)
}

/** DM: remove a candidate day (backup or suggestion). */
export async function removeCandidateDay(campaignId: string, date: string): Promise<void> {
  if (!supabase) return
  const { error } = await supabase
    .from('session_candidates')
    .delete()
    .eq('campaign_id', campaignId)
    .eq('date', date)
  if (error) throw new Error(error.message)
}

/** DM: remove every candidate day (used when locking a date in / closing the poll). */
export async function clearCandidateDays(campaignId: string): Promise<void> {
  if (!supabase) return
  const { error } = await supabase.from('session_candidates').delete().eq('campaign_id', campaignId)
  if (error) throw new Error(error.message)
}

/** Player: suggest a day for the DM to consider (no-op if it's already a candidate). */
export async function suggestCandidateDay(campaignId: string, userId: string, date: string): Promise<void> {
  if (!supabase) throw new Error('Not signed in.')
  const { error } = await supabase.from('session_candidates').upsert(
    { campaign_id: campaignId, date, status: 'proposed', suggested_by: userId },
    { onConflict: 'campaign_id,date', ignoreDuplicates: true },
  )
  if (error) throw new Error(error.message)
}

/** Player: withdraw their own still-pending suggestion. */
export async function withdrawSuggestedDay(campaignId: string, userId: string, date: string): Promise<void> {
  if (!supabase) return
  const { error } = await supabase
    .from('session_candidates')
    .delete()
    .eq('campaign_id', campaignId)
    .eq('date', date)
    .eq('suggested_by', userId)
    .eq('status', 'proposed')
  if (error) throw new Error(error.message)
}

/** Every member's per-day availability for a campaign the user belongs to. */
export async function getSessionAvailability(cloudCampaignId: string): Promise<SessionAvailability[]> {
  if (!supabase || demoSkipsCloud()) return []
  const { data, error } = await supabase
    .from('session_availability')
    .select('user_id, date, status, profiles ( display_name, avatar_url )')
    .eq('campaign_id', cloudCampaignId)
  if (error || !data) return []
  return (data as unknown as Record<string, unknown>[]).map((r) => {
    const p = (Array.isArray(r.profiles) ? r.profiles[0] : r.profiles) as
      | { display_name: string | null; avatar_url: string | null }
      | undefined
    return {
      userId: r.user_id as string,
      date: r.date as string,
      status: r.status as RsvpStatus,
      displayName: p?.display_name || 'Player',
      avatarUrl: p?.avatar_url ?? null,
    }
  })
}

/** Player: set their availability for a candidate day. */
export async function setMyAvailability(
  campaignId: string,
  userId: string,
  date: string,
  status: RsvpStatus,
): Promise<void> {
  if (!supabase) throw new Error('Not signed in.')
  const { error } = await supabase.from('session_availability').upsert(
    { campaign_id: campaignId, user_id: userId, date, status, updated_at: new Date().toISOString() },
    { onConflict: 'campaign_id,user_id,date' },
  )
  if (error) throw new Error(error.message)
}

/** Player: clear their availability for a day (back to no answer). */
export async function clearMyAvailability(campaignId: string, userId: string, date: string): Promise<void> {
  if (!supabase) return
  const { error } = await supabase
    .from('session_availability')
    .delete()
    .eq('campaign_id', campaignId)
    .eq('user_id', userId)
    .eq('date', date)
  if (error) throw new Error(error.message)
}

/** DM: clear all availability for a campaign (used when locking a date in). */
export async function clearAllAvailability(campaignId: string): Promise<void> {
  if (!supabase) return
  const { error } = await supabase.from('session_availability').delete().eq('campaign_id', campaignId)
  if (error) throw new Error(error.message)
}

// --- Shared entities (Phase 3c) --------------------------------------------
// Live published entity copies. `pushEntity` uploads the reveal-safe, spoiler-
// redacted snapshot (see lib/reveal.ts); it is the DM's explicit "publish" step,
// so players never see unpushed edits. Un-sharing deletes the row (retracts it
// live). Players read `shared_entities` directly (RLS restricts to members).

export interface SharedEntityRow {
  id: string
  kind: string
  data: RevealedEntity
  pushedAt: string
}

/** Publish (upsert) a reveal-safe snapshot of an entity for players. */
export async function pushEntity(
  campaignId: string,
  id: string,
  kind: string,
  data: RevealedEntity,
): Promise<void> {
  if (demoSkipsCloud()) return
  if (!supabase) throw new Error('Not signed in.')
  const { error } = await supabase.from('shared_entities').upsert(
    { id, campaign_id: campaignId, kind, data, pushed_at: new Date().toISOString() },
    { onConflict: 'id' },
  )
  if (error) throw new Error(error.message)
}

/** Stop sharing an entity — removes it from players immediately. */
export async function unshareEntity(id: string): Promise<void> {
  if (demoSkipsCloud()) return
  if (!supabase) return
  const { error } = await supabase.from('shared_entities').delete().eq('id', id)
  if (error) throw new Error(error.message)
}

/** The live set of entities shared with the current player for a campaign. */
export async function getSharedEntities(cloudCampaignId: string): Promise<SharedEntityRow[]> {
  if (!supabase || demoSkipsCloud()) return []
  const { data, error } = await supabase
    .from('shared_entities')
    .select('id, kind, data, pushed_at')
    .eq('campaign_id', cloudCampaignId)
    .neq('kind', LINKS_KIND)
    .order('pushed_at', { ascending: false })
  if (error || !data) return []
  return data.map((r) => ({
    id: r.id as string,
    kind: r.kind as string,
    data: r.data as RevealedEntity,
    pushedAt: r.pushed_at as string,
  }))
}

/** DM: publish the campaign's links for players (best effort; the campaign
 *  must already be shared). The row id is the campaign id. */
export async function publishCampaignLinks(campaignId: string, links: ExternalLink[]): Promise<void> {
  if (!supabase || demoSkipsCloud()) return
  try {
    await supabase.from('shared_entities').upsert(
      { id: campaignId, campaign_id: campaignId, kind: LINKS_KIND, data: linksSnapshot(links), pushed_at: new Date().toISOString() },
      { onConflict: 'id' },
    )
  } catch {
    // Not shared yet, or offline. The next change publishes again.
  }
}

/** The DM's links for a campaign the player joined. In the demo they come from
 *  the demo DM campaign, since the demo never reaches Supabase. */
export async function getSharedLinks(cloudCampaignId: string): Promise<ExternalLink[]> {
  if (isDemoCloud(cloudCampaignId)) {
    const dm = await db.campaigns.filter((c) => c.role === 'dm').first()
    return linksFromSnapshot({ links: dm?.externalLinks })
  }
  if (!supabase || demoSkipsCloud()) return []
  const { data, error } = await supabase
    .from('shared_entities')
    .select('data')
    .eq('campaign_id', cloudCampaignId)
    .eq('kind', LINKS_KIND)
    .maybeSingle()
  if (error || !data) return []
  return linksFromSnapshot(data.data)
}

// --- Notifications (T-19 Phase 2) ------------------------------------------
// App-wide, per-recipient in-app notifications (see migration 0029). A campaign
// member addresses a row to another member of the same campaign, stamped as
// themselves; the recipient reads / marks read / dismisses only their own. The
// notify* helpers are BEST-EFFORT: a notification never blocks or breaks the
// action that produced it, so they resolve recipients, insert, and swallow any
// error. Scheduling is the first producer; `type` + `payload` keep it reusable.

// NotificationType and AppNotification live in lib/notificationRow (re-exported).
export type { AppNotification, NotificationType }

/** The signed-in user's recent notifications (newest first), across campaigns. */
export async function getNotifications(userId: string, limit = 30): Promise<AppNotification[]> {
  if (!supabase || demoSkipsCloud()) return []
  const query = (cols: string) =>
    supabase!
      .from('notifications')
      .select(cols)
      .eq('recipient_id', userId)
      .order('created_at', { ascending: false })
      .limit(limit)
  const base = 'id, campaign_id, actor_id, type, payload, read_at, created_at'
  let { data, error } = await query(`${base}, actor:profiles!actor_id ( display_name ), campaign:campaigns ( name )`)
  // If the embeds fail, still show the feed, with neutral names.
  if (error) ({ data, error } = await query(base))
  if (error || !data) return []
  return (data as unknown as NotificationRow[]).map(toAppNotification)
}

/** Mark one notification read (no-op if already read). */
export async function markNotificationRead(id: string): Promise<void> {
  if (demoSkipsCloud()) return
  if (!supabase) return
  await supabase
    .from('notifications')
    .update({ read_at: new Date().toISOString() })
    .eq('id', id)
    .is('read_at', null)
}

/** Mark all of the user's unread notifications read. */
export async function markAllNotificationsRead(userId: string): Promise<void> {
  if (demoSkipsCloud()) return
  if (!supabase) return
  await supabase
    .from('notifications')
    .update({ read_at: new Date().toISOString() })
    .eq('recipient_id', userId)
    .is('read_at', null)
}

/** Dismiss (delete) one notification. */
export async function deleteNotification(id: string): Promise<void> {
  if (demoSkipsCloud()) return
  if (!supabase) return
  await supabase.from('notifications').delete().eq('id', id)
}

interface NewNotification {
  campaignId: string
  recipientId: string
  actorId: string
  type: NotificationType
  payload: Record<string, unknown>
}

async function insertNotifications(rows: NewNotification[]): Promise<void> {
  if (!supabase || rows.length === 0) return
  const { error } = await supabase.from('notifications').insert(
    rows.map((r) => ({
      campaign_id: r.campaignId,
      recipient_id: r.recipientId,
      actor_id: r.actorId,
      type: r.type,
      payload: r.payload,
    })),
  )
  if (error) console.warn('[notify] insert failed:', error.message)
}

/** Resolve the campaign's members, its DM, and the actor's own display name. */
async function resolveNotifyContext(campaignId: string, actorId: string) {
  const members = await getCampaignMembers(campaignId)
  const dm = members.find((m) => m.role === 'dm') ?? null
  const actorName = members.find((m) => m.userId === actorId)?.displayName ?? 'Someone'
  return { members, dm, actorName }
}

/** Player suggested a day → tell the DM. */
export async function notifyDaySuggested(
  campaignId: string,
  actorId: string,
  campaignName: string,
  date: string,
): Promise<void> {
  try {
    const { dm, actorName } = await resolveNotifyContext(campaignId, actorId)
    if (!dm || dm.userId === actorId) return
    await insertNotifications([
      { campaignId, recipientId: dm.userId, actorId, type: 'session_suggested', payload: { date, actorName, campaignName } },
    ])
  } catch (e) {
    console.warn('[notify] day suggested:', e)
  }
}

/** DM approved or declined a player's suggested day → tell that player. */
export async function notifySuggestionDecision(
  campaignId: string,
  actorId: string,
  campaignName: string,
  recipientId: string,
  date: string,
  approved: boolean,
): Promise<void> {
  try {
    if (!recipientId || recipientId === actorId) return
    const { actorName } = await resolveNotifyContext(campaignId, actorId)
    await insertNotifications([
      {
        campaignId,
        recipientId,
        actorId,
        type: approved ? 'session_approved' : 'session_declined',
        payload: { date, actorName, campaignName },
      },
    ])
  } catch (e) {
    console.warn('[notify] suggestion decision:', e)
  }
}

/** DM set / locked in / moved the session date → tell every other member. */
export async function notifyScheduleSet(
  campaignId: string,
  actorId: string,
  campaignName: string,
  date: string,
  time: string | null,
  rescheduled: boolean,
): Promise<void> {
  try {
    const { members, actorName } = await resolveNotifyContext(campaignId, actorId)
    const rows = members
      .filter((m) => m.userId !== actorId)
      .map((m) => ({
        campaignId,
        recipientId: m.userId,
        actorId,
        type: (rescheduled ? 'session_rescheduled' : 'session_scheduled') as NotificationType,
        payload: { date, time, actorName, campaignName },
      }))
    await insertNotifications(rows)
  } catch (e) {
    console.warn('[notify] schedule set:', e)
  }
}

/** Player RSVP'd no/maybe to the primary date → tell the DM. */
export async function notifyRsvp(
  campaignId: string,
  actorId: string,
  campaignName: string,
  date: string | null,
  status: RsvpStatus,
): Promise<void> {
  try {
    const { dm, actorName } = await resolveNotifyContext(campaignId, actorId)
    if (!dm || dm.userId === actorId) return
    await insertNotifications([
      { campaignId, recipientId: dm.userId, actorId, type: 'session_rsvp', payload: { date, status, actorName, campaignName } },
    ])
  } catch (e) {
    console.warn('[notify] rsvp:', e)
  }
}

// ── Party loot & gold tracker (shared, member-writable, live) ──────────────
// Both the DM and players read + write these. See migration 0011.

export type CoinKey = 'pp' | 'gp' | 'ep' | 'sp' | 'cp'
export type Treasury = Record<CoinKey, number>
export const EMPTY_TREASURY: Treasury = { pp: 0, gp: 0, ep: 0, sp: 0, cp: 0 }

export interface LootItem {
  id: string
  name: string
  qty: number
  value: string
  claimedBy: string
  notes: string
  createdAt: string
}

/** The campaign's shared coin purse (zeros if no row exists yet). */
export async function getTreasury(cloudCampaignId: string): Promise<Treasury> {
  if (!supabase) return { ...EMPTY_TREASURY }
  const { data } = await supabase
    .from('party_treasury')
    .select('pp, gp, ep, sp, cp')
    .eq('campaign_id', cloudCampaignId)
    .maybeSingle()
  if (!data) return { ...EMPTY_TREASURY }
  return { pp: data.pp ?? 0, gp: data.gp ?? 0, ep: data.ep ?? 0, sp: data.sp ?? 0, cp: data.cp ?? 0 }
}

/** Replace the shared coin purse (last write wins). */
export async function setTreasury(cloudCampaignId: string, coins: Treasury, userId: string): Promise<void> {
  if (!supabase) throw new Error('Not signed in')
  const { error } = await supabase.from('party_treasury').upsert(
    { campaign_id: cloudCampaignId, ...coins, updated_at: new Date().toISOString(), updated_by: userId },
    { onConflict: 'campaign_id' },
  )
  if (error) throw new Error(error.message)
}

/** The campaign's shared loot list, oldest first. */
export async function getLoot(cloudCampaignId: string): Promise<LootItem[]> {
  if (!supabase || demoSkipsCloud()) return []
  const { data, error } = await supabase
    .from('party_loot')
    .select('id, name, qty, value, claimed_by, notes, created_at')
    .eq('campaign_id', cloudCampaignId)
    .order('created_at', { ascending: true })
  if (error || !data) return []
  return data.map((r) => ({
    id: r.id as string,
    name: (r.name as string) ?? '',
    qty: (r.qty as number) ?? 1,
    value: (r.value as string) ?? '',
    claimedBy: (r.claimed_by as string) ?? '',
    notes: (r.notes as string) ?? '',
    createdAt: r.created_at as string,
  }))
}

export async function addLootItem(
  cloudCampaignId: string,
  id: string,
  item: { name: string; qty: number; value: string; claimedBy: string; notes: string },
  userId: string,
): Promise<void> {
  if (!supabase) throw new Error('Not signed in')
  const { error } = await supabase.from('party_loot').insert({
    id,
    campaign_id: cloudCampaignId,
    name: item.name,
    qty: item.qty,
    value: item.value,
    claimed_by: item.claimedBy,
    notes: item.notes,
    created_by: userId,
  })
  if (error) throw new Error(error.message)
}

export async function updateLootItem(
  id: string,
  patch: Partial<{ name: string; qty: number; value: string; claimedBy: string; notes: string }>,
): Promise<void> {
  if (!supabase) throw new Error('Not signed in')
  const row: Record<string, unknown> = { updated_at: new Date().toISOString() }
  if (patch.name !== undefined) row.name = patch.name
  if (patch.qty !== undefined) row.qty = patch.qty
  if (patch.value !== undefined) row.value = patch.value
  if (patch.claimedBy !== undefined) row.claimed_by = patch.claimedBy
  if (patch.notes !== undefined) row.notes = patch.notes
  const { error } = await supabase.from('party_loot').update(row).eq('id', id)
  if (error) throw new Error(error.message)
}

export async function deleteLootItem(id: string): Promise<void> {
  if (!supabase) return
  const { error } = await supabase.from('party_loot').delete().eq('id', id)
  if (error) throw new Error(error.message)
}
