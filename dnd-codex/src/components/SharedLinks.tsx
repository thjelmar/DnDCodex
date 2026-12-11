import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../auth/AuthProvider'
import { getSharedLinks } from '../auth/cloud'
import { safeHttpUrl } from '../lib/safeUrl'
import { Icon } from './Icon'
import type { ExternalLink } from '../db/types'

/** The links the DM published for this campaign. Re-reads on realtime changes. */
export function useSharedLinks(linkedCampaignId: string | null | undefined): ExternalLink[] {
  const [links, setLinks] = useState<ExternalLink[]>([])
  const { session } = useAuth()
  const token = session?.access_token ?? null

  useEffect(() => {
    if (!linkedCampaignId) {
      setLinks([])
      return
    }
    let cancelled = false
    const refresh = async () => {
      const next = await getSharedLinks(linkedCampaignId)
      if (!cancelled) setLinks(next)
    }
    refresh()
    // Same rule as useSharedEntities: join the channel only once the socket has the user's token.
    if (!supabase || !token) return
    const sb = supabase
    const channel = sb
      .channel(`shared-links-${linkedCampaignId}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'shared_entities', filter: `campaign_id=eq.${linkedCampaignId}` },
        refresh,
      )
      .subscribe()
    return () => {
      cancelled = true
      sb.removeChannel(channel)
    }
  }, [linkedCampaignId, token])

  return links
}

// The DM's links, read-only: players can open them but not change them.
export function SharedLinks({ links }: { links: ExternalLink[] }) {
  if (links.length === 0) return null
  return (
    <div className="row wrap" style={{ gap: 8, alignItems: 'center' }} data-testid="dm-links">
      <span className="faint" style={{ fontSize: 13 }}>From your DM</span>
      {links.map((l) => {
        const href = safeHttpUrl(l.url)
        if (!href) return null
        return (
          <span key={l.id} className="link-chip">
            <a href={href} target="_blank" rel="noreferrer noopener" className="link-chip-open" title={href}>
              <Icon name="link" size={13} /> {l.label} <span className="faint"><Icon name="external" size={12} /></span>
            </a>
          </span>
        )
      })}
    </div>
  )
}
