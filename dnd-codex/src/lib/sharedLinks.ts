import { safeHttpUrl } from './safeUrl'
import type { ExternalLink } from '../db/types'

// The DM's campaign links, published for players. They ride in the existing
// `shared_entities` table as one row of kind 'links' whose id is the campaign's
// own id, so no database change is needed. Only http(s) URLs are ever stored or
// shown (T-159); anything else is dropped on both sides.

export const LINKS_KIND = 'links'

/** Keep only links with an http(s) URL, with the URL in its checked form. */
export function safeLinks(raw: unknown): ExternalLink[] {
  if (!Array.isArray(raw)) return []
  const out: ExternalLink[] = []
  for (const l of raw) {
    if (!l || typeof l !== 'object') continue
    const { id, label, url } = l as Partial<ExternalLink>
    const href = safeHttpUrl(url)
    if (!href || typeof id !== 'string') continue
    out.push({ id, label: typeof label === 'string' && label.trim() ? label : href, url: href })
  }
  return out
}

/** The row body the DM publishes. */
export function linksSnapshot(links: ExternalLink[]): { kind: string; title: string; sections: never[]; links: ExternalLink[] } {
  return { kind: LINKS_KIND, title: 'Campaign links', sections: [], links: safeLinks(links) }
}

/** The links a player reads back out of a published row's data. */
export function linksFromSnapshot(data: unknown): ExternalLink[] {
  return safeLinks((data as { links?: unknown } | null)?.links)
}
