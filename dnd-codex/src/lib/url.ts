import { safeHttpUrl } from './safeUrl'

// Normalizes a user-entered link to a safe http(s) URL. Adds https:// when no
// scheme is given, and rejects other schemes (javascript:, data:, …) so a
// stored link can't be used to inject script. The result always passes
// `safeHttpUrl`, the check every render site runs again.
export function normalizeUrl(raw: string): string | null {
  const url = raw.trim()
  if (!url) return null
  let candidate: string
  if (/^https?:\/\//i.test(url)) candidate = url
  // Any other explicit scheme is rejected.
  else if (/^[a-z][a-z0-9+.-]*:/i.test(url)) return null
  else candidate = `https://${url}`
  return safeHttpUrl(candidate) ? candidate : null
}

/** A short display host for a URL, e.g. "dndbeyond.com". */
export function displayHost(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '')
  } catch {
    return url
  }
}
