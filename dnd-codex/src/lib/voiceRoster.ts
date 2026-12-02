// Pure helpers for the live Discord voice roster (T-43, security audit 2 N2).
// No imports, so specs can load them outside the app.

export interface VoiceMember {
  id: string
  name: string
  avatar?: string
  bot?: boolean
  muted?: boolean
  deafened?: boolean
  speaking?: boolean
}

export interface VoiceRosterData {
  channelId: string
  members: VoiceMember[]
  recording: boolean
  updatedAt?: string
}

/** The private Broadcast topic for a campaign's voice roster. */
export const voiceRosterTopic = (campaignId: string) => `voice:${campaignId}`

/** Channel options: private, so Realtime checks the realtime.messages policy (migration 0054). */
export const VOICE_CHANNEL_CONFIG = { private: true } as const

/**
 * What to subscribe to, or null when there's nothing to do: no campaign, no
 * linked Discord channel, no Supabase backend, no signed-in session (a private
 * channel needs one), or demo mode (which never touches Supabase).
 */
export function voiceRosterSubscription(
  campaignId: string | null | undefined,
  channelId: string | null | undefined,
  opts: { demo: boolean; backend: boolean; signedIn: boolean },
): { topic: string; config: typeof VOICE_CHANNEL_CONFIG } | null {
  if (opts.demo || !opts.backend || !opts.signedIn || !campaignId || !channelId) return null
  return { topic: voiceRosterTopic(campaignId), config: VOICE_CHANNEL_CONFIG }
}

/** Keep a broadcast only when it is a roster for the Discord channel this campaign links. */
export function acceptRoster(payload: unknown, channelId: string): VoiceRosterData | null {
  if (!payload || typeof payload !== 'object') return null
  const p = payload as Partial<VoiceRosterData>
  if (p.channelId !== channelId || !Array.isArray(p.members)) return null
  return { channelId, members: p.members, recording: p.recording === true, updatedAt: p.updatedAt }
}
