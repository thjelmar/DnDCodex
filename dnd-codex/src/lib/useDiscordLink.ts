import { useCallback, useEffect, useRef, useState } from 'react'
import { useAuth } from '../auth/AuthProvider'
import { clearLiveSessionVoice, readDiscordLink, type DiscordLink } from '../auth/cloud'
import { updateCampaign } from '../db/repo'
import type { Campaign } from '../db/types'
import { campaignVoiceRef, type DiscordChannelRef } from './discord'

/** How often the link is read again while a page stays open. */
const REFRESH_MS = 60_000

/**
 * A campaign's verified Discord link (T-304). `link` is null when there's none
 * (or it can't be read: signed out, demo). `loaded` turns true after the first
 * answer; `failed` when that read didn't work. A failed later read keeps the last
 * answer. `pollMs` reads more often, while a link code is waiting.
 */
export function useDiscordLink(cloudCampaignId: string | null | undefined, pollMs = REFRESH_MS) {
  const { user } = useAuth()
  const userId = user?.id
  const [state, setState] = useState<{ id: string; link: DiscordLink | null; failed: boolean } | null>(null)
  const current = useRef(cloudCampaignId)
  current.current = cloudCampaignId

  const refresh = useCallback(async () => {
    const id = cloudCampaignId
    if (!id || !userId) return
    try {
      const link = await readDiscordLink(id)
      if (current.current === id) setState({ id, link, failed: false })
    } catch {
      if (current.current === id) setState((s) => (s && s.id === id && !s.failed ? s : { id, link: null, failed: true }))
    }
  }, [cloudCampaignId, userId])

  useEffect(() => {
    void refresh()
    const timer = window.setInterval(() => void refresh(), pollMs)
    const onFocus = () => void refresh()
    window.addEventListener('focus', onFocus)
    return () => {
      window.clearInterval(timer)
      window.removeEventListener('focus', onFocus)
    }
  }, [refresh, pollMs])

  const mine = userId && state && state.id === cloudCampaignId ? state : null
  return { link: mine?.link ?? null, loaded: mine !== null, failed: mine?.failed ?? false, refresh }
}

/**
 * Clear the old-style fields on the campaign and its live session, so an old
 * link can't come back after an unlink. DM only; a failure is retried the next
 * time the link is seen.
 */
export async function forgetOldVoiceLink(campaign: Campaign): Promise<void> {
  if (campaign.discordGuildId || campaign.discordVoiceChannelId) {
    await updateCampaign(campaign.id, { discordGuildId: null, discordVoiceChannelId: null })
  }
  await clearLiveSessionVoice(campaign.id)
}

/**
 * The voice channel a DM's campaign uses: the verified link, or else the
 * old-style fields. Seeing a verified link clears those fields.
 */
export function useCampaignVoice(campaign: Campaign | null | undefined): {
  voice: DiscordChannelRef | null
  verified: boolean
} {
  const { link } = useDiscordLink(campaign?.id)
  const linkedChannel = link ? `${link.guildId}/${link.channelId}` : null
  const hasOld = Boolean(campaign?.discordGuildId || campaign?.discordVoiceChannelId)
  useEffect(() => {
    if (linkedChannel && campaign?.role === 'dm') void forgetOldVoiceLink(campaign).catch(() => {})
    // Once per link, and again if old fields reappear (a stale copy synced in).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [linkedChannel, hasOld, campaign?.id])
  return { voice: link ?? (campaign ? campaignVoiceRef(campaign) : null), verified: Boolean(link) }
}
