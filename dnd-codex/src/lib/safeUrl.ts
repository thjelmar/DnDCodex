// Render-time guard for user-supplied or imported URLs (security audit:
// CampaignLinks, N6, N7). React 18 doesn't block `javascript:` hrefs in
// production, and stored links can arrive from a backup import or a library
// row without passing through the editor's own check.
//
// The input is parsed with the same WHATWG URL parser the browser uses for
// `href`, so tricks such as leading control characters, embedded tabs or
// newlines (`java\tscript:`), and mixed case are seen exactly as the browser
// would see them. Only absolute http: and https: URLs pass; everything else,
// including relative paths and empty input, returns null. It never throws.

const ALLOWED_PROTOCOLS = new Set(['http:', 'https:'])

/**
 * Returns the URL as the browser would resolve it (`URL.href`) when it is an
 * absolute http(s) URL, or null otherwise. Use the returned string, not the
 * input, as the `href`, so what is rendered is what was checked.
 */
export function safeHttpUrl(input: unknown): string | null {
  if (typeof input !== 'string') return null
  if (!input.trim()) return null
  let parsed: URL
  try {
    // No base URL: relative input throws and is rejected.
    parsed = new URL(input)
  } catch {
    return null
  }
  if (!ALLOWED_PROTOCOLS.has(parsed.protocol)) return null
  if (!parsed.hostname) return null
  return parsed.href
}
