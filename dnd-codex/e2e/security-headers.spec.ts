import { readFileSync } from 'node:fs'
import { test, expect } from './fixtures'

// Security audit M3: the app and the public site ship response headers through a `_headers`
// file. The dev server can't send them, so this test parses the files and checks the
// entries that must stay. (The real headers were also checked in a browser against a static
// server that applies the file: see the PR description.)

function parse(path: string) {
  const blocks: { pattern: string; headers: Map<string, string>; detached: string[] }[] = []
  for (const line of readFileSync(path, 'utf8').split('\n')) {
    if (!line.trim() || line.trim().startsWith('#')) continue
    if (!/^\s/.test(line)) blocks.push({ pattern: line.trim(), headers: new Map(), detached: [] })
    else if (line.trim().startsWith('!')) blocks.at(-1)!.detached.push(line.trim().slice(1).trim())
    else {
      const i = line.indexOf(':')
      blocks.at(-1)!.headers.set(line.slice(0, i).trim().toLowerCase(), line.slice(i + 1).trim())
    }
  }
  return blocks
}

const common = (h: Map<string, string>) => {
  expect(h.get('x-content-type-options')).toBe('nosniff')
  expect(h.get('x-frame-options')).toBe('DENY')
  expect(h.get('referrer-policy')).toBe('strict-origin-when-cross-origin')
  expect(h.get('permissions-policy')).toBe('camera=(), microphone=(), geolocation=(), payment=()')
  // HSTS is switched on in Cloudflare by the owner, not in code.
  expect(h.has('strict-transport-security')).toBe(false)
}

test.describe('security headers files', () => {
  test('app: report-only CSP, framing off, no wildcard CORS on the page', () => {
    const blocks = parse('public/_headers')
    const all = blocks.find((b) => b.pattern === '/*')!
    common(all.headers)
    expect(all.headers.has('content-security-policy'), 'enforcing CSP is a follow-up').toBe(false)
    const csp = all.headers.get('content-security-policy-report-only')!
    expect(csp).toContain("default-src 'self'")
    expect(csp).toContain("script-src 'self' '__THEME_BOOT_HASH__'")
    expect(csp).toContain("object-src 'none'")
    expect(csp).toContain("base-uri 'none'")
    expect(csp).toContain("frame-ancestors 'none'")
    expect(csp).toContain('https://*.supabase.co')
    expect(csp).toContain('wss://*.supabase.co')
    expect(csp).toContain('https://api.open5e.com')
    expect(csp).not.toContain('report-uri')
    expect(csp).not.toMatch(/script-src[^;]*unsafe/)
    // Cloudflare injects the Web Analytics beacon at the edge: it loads from one host and reports to another.
    expect(csp).toContain("script-src 'self' '__THEME_BOOT_HASH__' https://static.cloudflareinsights.com;")
    expect(csp.match(/connect-src([^;]*)/)![1].split(' ')).toContain('https://cloudflareinsights.com')
    expect(csp.match(/cloudflareinsights\.com/g)).toHaveLength(2)
    for (const page of ['/', '/index.html']) {
      expect(blocks.find((b) => b.pattern === page)?.detached, page).toContain('Access-Control-Allow-Origin')
    }
  })

  test('app: the placeholder matches the one inline script in index.html', () => {
    const html = readFileSync('index.html', 'utf8')
    expect([...html.matchAll(/<script(?![^>]*\ssrc=)[^>]*>/g)].length).toBe(1)
  })

  test('site: enforcing CSP with hashed scripts only', () => {
    const all = parse('../site/public/_headers').find((b) => b.pattern === '/*')!
    common(all.headers)
    const csp = all.headers.get('content-security-policy')!
    expect(csp).toContain("default-src 'none'")
    expect(csp).toContain('script-src __SCRIPT_HASHES__ https://static.cloudflareinsights.com;')
    expect(csp).toContain("connect-src 'self' https://cloudflareinsights.com;")
    const connect = csp.match(/connect-src([^;]*)/)![1]
    expect(connect).not.toContain('*')
    expect(connect).not.toMatch(/\shttps?:(\s|$)/)
    expect(csp).toContain("frame-ancestors 'none'")
    expect(csp).not.toContain('unsafe-')
    // Web Analytics beacon: only these two hosts may appear, and script-src stays hash-only.
    expect([...csp.matchAll(/https?:\/\/[^\s;]+/g)].map((m) => m[0]).sort()).toEqual([
      'https://cloudflareinsights.com',
      'https://static.cloudflareinsights.com',
    ])
    expect(csp).not.toMatch(/script-src[^;]*(\*|unsafe|\sdata:|\shttps?:(\s|;|$))/)
  })

  test('site: workers.dev and preview URLs stay off', () => {
    const cfg = readFileSync('../site/wrangler.jsonc', 'utf8').replace(/^\s*\/\/.*$/gm, '')
    expect(cfg).toMatch(/"workers_dev":\s*false/)
    expect(cfg).toMatch(/"preview_urls":\s*false/)
    expect(cfg).toMatch(/"previews":\s*\{\}/)
  })
})
