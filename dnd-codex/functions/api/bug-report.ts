// Cloudflare Pages Function: POST /api/bug-report
//
// Receives a bug report from the app, stores it in Supabase (service role, so it
// bypasses RLS on the locked-down bug_reports table), and emails it to the
// maintainer via Resend. Same-origin with the site, so no CORS handling needed.
//
// Required environment variables (set in Cloudflare → Pages project → Settings →
// Environment variables; these are server-side secrets, NOT the VITE_ build vars):
//   RESEND_API_KEY              — a Resend API key
//   BUG_REPORT_TO               — inbox that receives reports (your email)
// Optional:
//   BUG_REPORT_FROM             — verified sender; defaults to Resend's test
//                                 address, which can only email your own inbox
//   SUPABASE_URL                — project URL (defaults to the known project)
//   SUPABASE_SERVICE_ROLE_KEY   — enables durable storage and sign-in checks;
//                                 email still works without it (storage is
//                                 skipped and every report counts as signed out)
//
// Abuse limits (security audit H5). Anyone can report without signing in, so:
//   * the body is capped at MAX_BODY (checked from Content-Length and again
//     while reading, in case the header is missing or wrong);
//   * `context` is capped at MAX_CONTEXT characters of JSON, and the short
//     strings are trimmed to fixed lengths;
//   * `reporterEmail` must look like one email address, or it is dropped;
//   * a screenshot must be a PNG, JPEG or WebP file (checked by its first bytes), or the
//     report is refused; its stored and attached type come from that check;
//   * the client's `userId` is ignored. The account id comes only from a valid
//     Supabase bearer token, which this function checks with Supabase Auth.
// A Cloudflare rate-limiting rule on POST /api/bug-report sits in front of this. It covers
// only the app address, so reports sent to any other address are refused (T-292).

import { readScreenshot, SCREENSHOT_ERROR } from '../../src/lib/imageType'
import { APP_ORIGIN } from '../_site'

interface Env {
  RESEND_API_KEY?: string
  BUG_REPORT_TO?: string
  BUG_REPORT_FROM?: string
  SUPABASE_URL?: string
  SUPABASE_SERVICE_ROLE_KEY?: string
}

interface BugReportPayload {
  description?: string
  reporterEmail?: string | null
  /** Ignored. Older clients send it; the account id now comes from the bearer token. */
  userId?: string | null
  route?: string
  userAgent?: string
  appVersion?: string
  context?: Record<string, unknown>
  type?: string
  /** Optional screenshot as a data URL (e.g. data:image/webp;base64,…). */
  screenshot?: string | null
}

const DEFAULT_SUPABASE_URL = 'https://hxdrkifgwrbqpcevvbit.supabase.co'
const DEFAULT_FROM = "Squonk's Table <onboarding@resend.dev>"
const MAX_DESCRIPTION = 8000
// ~4MB of base64 ≈ a downscaled screenshot; reject anything wildly bigger.
// (The whole body is capped at MAX_BODY, so that cap is the one that bites.)
const MAX_SCREENSHOT = 6_000_000
/** Largest request body accepted, in bytes. The app's screenshots are downscaled to 1600 px WebP. */
export const MAX_BODY = 4 * 1024 * 1024
/** Largest `context` kept, in characters of JSON. */
export const MAX_CONTEXT = 16 * 1024
const MAX_ROUTE = 512
const MAX_USER_AGENT = 512
const MAX_APP_VERSION = 64
const MAX_EMAIL = 254
// One plain address: no spaces, commas, angle brackets, quotes, or semicolons, so it can't
// smuggle a display name or a second recipient into reply_to.
const EMAIL_RE = /^[^\s@<>()",;:\\[\]]+@[^\s@<>()",;:\\[\]]+\.[^\s@<>()",;:\\[\]]+$/
// Ticket categories the reporter picks from (the owner can change it later).
const TYPES: Record<string, { label: string; emoji: string }> = {
  issue: { label: 'Issue', emoji: '🐛' },
  enhancement: { label: 'Enhancement', emoji: '✨' },
  feature: { label: 'New feature', emoji: '💡' },
}
// Types sent by clients from before categories existed.
const LEGACY_TYPES: Record<string, string> = { bug: 'issue', idea: 'feature', question: 'issue' }

function json(status: number, body: Record<string, unknown>): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  })
}

function esc(s: string): string {
  return s.replace(/[&<>]/g, (c) => (c === '&' ? '&amp;' : c === '<' ? '&lt;' : '&gt;'))
}

/** A trimmed string cut to `max` characters, or null when the value isn't a non-empty string. */
function shortString(value: unknown, max: number): string | null {
  if (typeof value !== 'string') return null
  const s = value.trim()
  return s ? s.slice(0, max) : null
}

/** The reporter's address if it is one plausible email address, else null. */
export function cleanEmail(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const s = value.trim()
  if (!s || s.length > MAX_EMAIL || !EMAIL_RE.test(s)) return null
  return s
}

/** The context object, or a short stand-in when it isn't an object or is too big. */
export function capContext(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {}
  let s: string
  try {
    s = JSON.stringify(value)
  } catch {
    return {}
  }
  if (s.length <= MAX_CONTEXT) return value as Record<string, unknown>
  return { truncated: true, originalLength: s.length, preview: s.slice(0, MAX_CONTEXT - 256) }
}

/** Read the body as text, giving up (null) once it passes `max` bytes. */
async function readCapped(request: Request, max: number): Promise<string | null> {
  if (!request.body) return ''
  const reader = request.body.getReader()
  const chunks: Uint8Array[] = []
  let total = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    total += value.byteLength
    if (total > max) {
      await reader.cancel().catch(() => {})
      return null
    }
    chunks.push(value)
  }
  const bytes = new Uint8Array(total)
  let at = 0
  for (const c of chunks) {
    bytes.set(c, at)
    at += c.byteLength
  }
  return new TextDecoder().decode(bytes)
}

/**
 * The signed-in user behind the request, proven by a Supabase access token in the
 * Authorization header. Null when there's no token, the token is invalid, or the
 * server can't check it. Never trusts an id the client sends in the body.
 */
async function verifiedUser(request: Request, env: Env): Promise<{ id: string; email: string | null } | null> {
  const token = (request.headers.get('authorization') || '').replace(/^Bearer\s+/i, '').trim()
  if (!token || !env.SUPABASE_SERVICE_ROLE_KEY) return null
  try {
    const base = env.SUPABASE_URL || DEFAULT_SUPABASE_URL
    const res = await fetch(`${base}/auth/v1/user`, {
      headers: { apikey: env.SUPABASE_SERVICE_ROLE_KEY, authorization: `Bearer ${token}` },
    })
    if (!res.ok) return null
    const user = (await res.json()) as { id?: unknown; email?: unknown }
    if (typeof user.id !== 'string' || !user.id) return null
    return { id: user.id, email: typeof user.email === 'string' ? user.email : null }
  } catch {
    return null
  }
}

export const onRequestPost: (context: { request: Request; env: Env }) => Promise<Response> = async ({
  request,
  env,
}) => {
  if (new URL(request.url).origin !== APP_ORIGIN) {
    return json(403, { error: `Reports can only be sent from ${APP_ORIGIN}.` })
  }
  const declared = Number(request.headers.get('content-length'))
  if (Number.isFinite(declared) && declared > MAX_BODY) return json(413, { error: 'Report too large.' })
  const body = await readCapped(request, MAX_BODY)
  if (body === null) return json(413, { error: 'Report too large.' })

  let payload: BugReportPayload
  try {
    payload = JSON.parse(body) as BugReportPayload
  } catch {
    return json(400, { error: 'Invalid JSON body.' })
  }
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    return json(400, { error: 'Invalid JSON body.' })
  }

  const description = typeof payload.description === 'string' ? payload.description.trim() : ''
  if (!description) return json(400, { error: 'A description is required.' })
  if (description.length > MAX_DESCRIPTION) return json(400, { error: 'Description too long.' })

  // An oversized screenshot is dropped and the report still goes through. Any other file
  // that isn't an allowed image refuses the whole report.
  const given =
    typeof payload.screenshot === 'string' && payload.screenshot.length <= MAX_SCREENSHOT ? payload.screenshot : ''
  const image = readScreenshot(given)
  if (given && !image) return json(400, { error: SCREENSHOT_ERROR })
  const screenshot = image ? `data:${image.mime};base64,${image.base64}` : null

  const user = await verifiedUser(request, env)
  const reporterEmail = cleanEmail(payload.reporterEmail)
  const emailVerified = !!(reporterEmail && user?.email && reporterEmail.toLowerCase() === user.email.toLowerCase())

  const givenType = typeof payload.type === 'string' ? payload.type : ''
  const rawType = givenType ? LEGACY_TYPES[givenType] ?? givenType : 'issue'
  const type = Object.hasOwn(TYPES, rawType) ? rawType : 'issue'

  const report = {
    description,
    reporter_email: reporterEmail,
    user_id: user?.id ?? null,
    route: shortString(payload.route, MAX_ROUTE),
    user_agent: shortString(payload.userAgent, MAX_USER_AGENT),
    app_version: shortString(payload.appVersion, MAX_APP_VERSION),
    context: capContext(payload.context),
    report_type: type,
    category: type,
    source: 'site',
    screenshot,
  }

  // 1) Store it (best-effort — never fail the whole request just because storage
  //    is unconfigured or hiccups; the email is the primary channel).
  let stored = false
  let ticketNumber: number | null = null
  if (env.SUPABASE_SERVICE_ROLE_KEY) {
    try {
      const base = env.SUPABASE_URL || DEFAULT_SUPABASE_URL
      const res = await fetch(`${base}/rest/v1/bug_reports?select=number`, {
        method: 'POST',
        headers: {
          apikey: env.SUPABASE_SERVICE_ROLE_KEY,
          authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,
          'content-type': 'application/json',
          prefer: 'return=representation',
        },
        body: JSON.stringify(report),
      })
      stored = res.ok
      if (res.ok) {
        const rows = (await res.json().catch(() => [])) as { number?: number }[]
        ticketNumber = rows[0]?.number ?? null
      }
    } catch {
      stored = false
    }
  }

  // 2) Email it. This is the channel the user asked for, so a failure here is a
  //    real failure the client should hear about.
  if (!env.RESEND_API_KEY || !env.BUG_REPORT_TO) {
    return json(500, { error: 'Email is not configured on the server.', stored })
  }

  const summary = description.split('\n')[0].replace(/[\r\n]+/g, ' ').slice(0, 80)
  const kind = TYPES[type]
  const ctx = report.context as Record<string, unknown>
  const from = report.reporter_email
    ? `${report.reporter_email} ${emailVerified ? '(matches the signed-in account)' : '(unverified)'}`
    : '(not provided)'
  const rows: [string, string][] = [
    ['Type', kind.label],
    ['From', from],
    ['Account user id', report.user_id || '(signed out)'],
    ['Route', report.route || '(unknown)'],
    ['App version', report.app_version || '(unknown)'],
    ['User agent', report.user_agent || '(unknown)'],
    ['Screenshot', screenshot ? 'attached' : 'none'],
    ['Stored in Supabase', stored ? (ticketNumber ? `yes, as T-${ticketNumber}` : 'yes') : 'no'],
  ]
  const metaText = rows.map(([k, v]) => `${k}: ${v}`).join('\n')
  const metaHtml = rows.map(([k, v]) => `<tr><td style="color:#8a83a0;padding:2px 12px 2px 0">${esc(k)}</td><td>${esc(v)}</td></tr>`).join('')
  const contextText = Object.keys(ctx).length ? `\n\nContext:\n${JSON.stringify(ctx, null, 2)}` : ''

  const text = `${description}\n\n—\n${metaText}${contextText}`
  const html = `<div style="font-family:system-ui,sans-serif;line-height:1.5">
    <p style="white-space:pre-wrap;font-size:15px">${esc(description)}</p>
    <hr style="border:none;border-top:1px solid #ddd;margin:16px 0"/>
    <table style="font-size:13px;border-collapse:collapse">${metaHtml}</table>
    ${Object.keys(ctx).length ? `<pre style="font-size:12px;background:#f6f5fa;padding:10px;border-radius:6px;overflow:auto">${esc(JSON.stringify(ctx, null, 2))}</pre>` : ''}
  </div>`

  const attachment = image
    ? { filename: `screenshot.${image.ext}`, content: image.base64, content_type: image.mime }
    : null
  try {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        authorization: `Bearer ${env.RESEND_API_KEY}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        from: env.BUG_REPORT_FROM || DEFAULT_FROM,
        to: [env.BUG_REPORT_TO],
        reply_to: report.reporter_email || undefined,
        subject: `${kind.emoji} ${ticketNumber ? `T-${ticketNumber} ` : ''}${kind.label}: ${summary}`,
        text,
        html,
        attachments: attachment ? [attachment] : undefined,
      }),
    })
    if (!res.ok) {
      const detail = await res.text().catch(() => '')
      return json(502, { error: 'Could not send the email.', detail: detail.slice(0, 300), stored })
    }
  } catch {
    return json(502, { error: 'Could not reach the email service.', stored })
  }

  return json(200, { ok: true, stored })
}
