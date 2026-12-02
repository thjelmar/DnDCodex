import { useEffect, useState } from 'react'
import { supabase } from './supabase'
import { isDemo } from './demo'
import { useAuth } from '../auth/AuthProvider'
import { acceptRoster, voiceRosterSubscription, type VoiceRosterData } from './voiceRoster'

// The live Discord voice roster (T-43). The voice bot posts it to
// /api/voice-roster, which broadcasts it on the campaign's PRIVATE Realtime
// channel "voice:<campaign id>" (security audit 2, N2). Only the campaign's
// members and owner can join that channel, and no client can broadcast on it.
// This is ephemeral broadcast data: nothing is read from or written to the
// database.

export {
  voiceRosterTopic,
  voiceRosterSubscription,
  acceptRoster,
  VOICE_CHANNEL_CONFIG,
  type VoiceMember,
  type VoiceRosterData,
} from './voiceRoster'

/**
 * Subscribe to the voice roster for a campaign's linked Discord channel.
 * `campaignId` is the cloud campaign id (the DM's campaign id, or a player's
 * linkedCampaignId). Returns the latest snapshot, or null when there's nothing
 * to show.
 */
export function useVoiceRoster(
  campaignId: string | null | undefined,
  channelId: string | null | undefined,
): VoiceRosterData | null {
  const { session } = useAuth()
  const token = session?.access_token ?? null
  const [roster, setRoster] = useState<VoiceRosterData | null>(null)
  useEffect(() => {
    setRoster(null)
    const sb = supabase
    const sub = voiceRosterSubscription(campaignId, channelId, { demo: isDemo(), backend: !!sb, signedIn: !!token })
    if (!sub || !sb || !channelId) return
    try {
      void sb.realtime.setAuth(token)
    } catch {
      /* the session token is applied on the next refresh */
    }
    const ch = sb.channel(sub.topic, { config: sub.config })
    ch.on('broadcast', { event: 'voice' }, (msg) => {
      const next = acceptRoster(msg.payload, channelId)
      if (next) setRoster(next)
    }).subscribe()
    return () => {
      void sb.removeChannel(ch)
    }
  }, [campaignId, channelId, token])
  return roster
}
