// Cloudflare Pages Function: owner-only ticket API (site bug reports + your own
// tickets share the bug_reports table).
//   GET    /api/bug-reports   → list all tickets (newest first)
//   POST   /api/bug-reports   → add an owner ticket ({ title, description?, category?, priority?, status?, is_public?, follow_up_of? })
//   PATCH  /api/bug-reports   → edit one ticket ({ id, ...fields })
//   DELETE /api/bug-reports   → delete one ticket ({ id })
//
// The bug_reports table has RLS on with no policies, so it's unreadable by any
// client key — reads/writes here go through the service role. Access is gated to
// the maintainer: the caller must send their Supabase session token, which we
// verify against Supabase Auth and whose email must match an admin email (below).
// This keeps report contents (which include reporter emails) private to the owner
// even though the endpoint is public.
//
// Admin emails (server-side only; none of them reach the browser bundle):
//   TICKETS_ADMIN_EMAIL — a private sign-in email for the Tickets page. Store it as
//                         an encrypted Cloudflare secret. Nothing else reads it, so
//                         it's never a bug-report contact or sender.
//   BUG_ADMIN_EMAIL     — the app account email allowed to view reports. Defaults
//                         to the address in BUG_REPORT_TO.
// A caller whose email matches either one is the admin.

interface Env {
  TICKETS_ADMIN_EMAIL?: string
  BUG_ADMIN_EMAIL?: string
  BUG_REPORT_TO?: string
  SUPABASE_URL?: string
  SUPABASE_SERVICE_ROLE_KEY?: string
}

const DEFAULT_SUPABASE_URL = 'https://hxdrkifgwrbqpcevvbit.supabase.co'
const STATUSES = new Set(['reported', 'planned', 'in_progress', 'testing', 'released'])
const CATEGORIES = new Set(['issue', 'enhancement', 'feature'])
const PRIORITIES = new Set(['urgent', 'high', 'medium', 'low'])
const MAX_TEXT = 8000

type Fields = Record<string, unknown>

/**
 * Validate the editable fields in a request body. Returns only the fields that
 * were present (so PATCH can send a partial update), or an error message.
 */
function pickFields(body: Fields): { fields: Fields } | { error: string } {
  const out: Fields = {}
  const text = (key: string) => {
    if (!(key in body)) return
    const v = body[key]
    if (v === null || v === '') out[key] = null
    else if (typeof v === 'string' && v.length <= MAX_TEXT) out[key] = v.trim() || null
    else throw new Error(`Invalid ${key}.`)
  }
  const oneOf = (key: string, allowed: Set<string>, nullable: boolean) => {
    if (!(key in body)) return
    const v = body[key]
    if (v === null && nullable) out[key] = null
    else if (typeof v === 'string' && allowed.has(v)) out[key] = v
    else throw new Error(`Invalid ${key}.`)
  }
  try {
    text('title')
    text('description')
    text('resolution_note')
    text('claimed_by')
    oneOf('category', CATEGORIES, true)
    oneOf('priority', PRIORITIES, true)
    oneOf('status', STATUSES, false)
    if ('follow_up_of' in body) {
      // The ticket NUMBER this one follows up (T-5 → 5), or null to unlink.
      const v = body.follow_up_of
      if (v === null) out.follow_up_of = null
      else if (typeof v === 'number' && Number.isInteger(v) && v > 0) out.follow_up_of = v
      else throw new Error('Invalid follow_up_of.')
    }
    if ('is_public' in body) {
      if (typeof body.is_public !== 'boolean') throw new Error('Invalid is_public.')
      out.is_public = body.is_public
    }
  } catch (e) {
    return { error: (e as Error).message }
  }
  if ('status' in out) out.released_at = out.status === 'released' ? new Date().toISOString() : null
  return { fields: out }
}

/** A friendlier message for the link constraints (0022_ticket_links.sql). */
function linkError(detail: string): string | null {
  if (detail.includes('23503')) return 'There’s no ticket with that number.'
  if (detail.includes('bug_reports_follow_up_not_self')) return 'A ticket can’t follow up itself.'
  if (detail.includes('follow_up_of')) return 'Ticket links need the 0022_ticket_links.sql migration.'
  return null
}

function rest(env: Env, path: string, init: RequestInit = {}): Promise<Response> {
  const base = env.SUPABASE_URL || DEFAULT_SUPABASE_URL
  return fetch(`${base}/rest/v1/${path}`, {
    ...init,
    headers: {
      apikey: env.SUPABASE_SERVICE_ROLE_KEY!,
      authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY!}`,
      'content-type': 'application/json',
      ...(init.headers as Record<string, string> | undefined),
    },
  })
}

async function readBody(request: Request): Promise<Fields | null> {
  try {
    const b = await request.json()
    return b && typeof b === 'object' ? (b as Fields) : null
  } catch {
    return null
  }
}

function json(status: number, body: Record<string, unknown>): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  })
}

/**
 * A bare email address, lowercased. Accepts a mail-style value such as
 * `Squonk's Table <owner@example.com>` (the form BUG_REPORT_TO takes when it names
 * a sender), because comparing that whole string with a sign-in email never matches.
 */
function bareAddress(value: string | undefined): string {
  const raw = (value || '').trim()
  const bracketed = raw.match(/<([^<>\s]+@[^<>\s]+)>/)
  return (bracketed ? bracketed[1] : raw).trim().toLowerCase()
}

type AdminEnv = Pick<Env, 'TICKETS_ADMIN_EMAIL' | 'BUG_ADMIN_EMAIL' | 'BUG_REPORT_TO'>

/** Every email allowed on the Tickets page: the private one, then the bug-report one. */
export function adminEmails(env: AdminEnv): string[] {
  const list = [
    bareAddress(env.TICKETS_ADMIN_EMAIL),
    bareAddress(env.BUG_ADMIN_EMAIL || env.BUG_REPORT_TO),
  ]
  return [...new Set(list.filter(Boolean))]
}

/** Verify the caller's Supabase token and that they're the configured admin. */
async function requireAdmin(
  request: Request,
  env: Env,
): Promise<{ ok: true } | { ok: false; status: number; error: string }> {
  if (!env.SUPABASE_SERVICE_ROLE_KEY) {
    return { ok: false, status: 500, error: 'Server storage is not configured.' }
  }
  const admins = adminEmails(env)
  if (admins.length === 0) return { ok: false, status: 500, error: 'No admin email is configured.' }

  const token = (request.headers.get('authorization') || '').replace(/^Bearer\s+/i, '').trim()
  if (!token) return { ok: false, status: 401, error: 'Sign in to view reports.' }

  const base = env.SUPABASE_URL || DEFAULT_SUPABASE_URL
  let email = ''
  try {
    const res = await fetch(`${base}/auth/v1/user`, {
      headers: { apikey: env.SUPABASE_SERVICE_ROLE_KEY, authorization: `Bearer ${token}` },
    })
    if (!res.ok) return { ok: false, status: 401, error: 'Your session is invalid — sign in again.' }
    const user = (await res.json()) as { email?: string }
    email = (user.email || '').trim().toLowerCase()
  } catch {
    return { ok: false, status: 502, error: 'Could not verify your session.' }
  }

  if (!email || !admins.includes(email)) {
    return { ok: false, status: 403, error: 'You don’t have access to bug reports.' }
  }
  return { ok: true }
}

type Handler = (ctx: { request: Request; env: Env }) => Promise<Response>

export const onRequestGet: Handler = async ({ request, env }) => {
  const gate = await requireAdmin(request, env)
  // `?probe=1` answers only "is this caller the admin?" so the app can decide whether
  // to show the Tickets link without holding any email. No email or data is returned.
  if (new URL(request.url).searchParams.get('probe') === '1') {
    if (gate.ok) return json(200, { admin: true })
    if (gate.status === 401 || gate.status === 403) return json(200, { admin: false })
    return json(gate.status, { error: gate.error })
  }
  if (!gate.ok) return json(gate.status, { error: gate.error })

  try {
    // Embed the comment thread + commit list (0030_ticket_threads.sql). Fall
    // back to the plain select if that migration hasn't run yet, so the page
    // keeps working either way.
    const embed =
      'bug_reports?select=*,ticket_comments(id,ticket_number,author,body,created_at),' +
      'ticket_commits(id,ticket_number,sha,subject,created_at)' +
      '&order=created_at.desc&ticket_comments.order=created_at.asc&ticket_commits.order=created_at.asc'
    let res = await rest(env, embed)
    if (!res.ok) res = await rest(env, 'bug_reports?select=*&order=created_at.desc')
    if (!res.ok) {
      const detail = await res.text().catch(() => '')
      return json(502, { error: 'Could not load tickets.', detail: detail.slice(0, 300) })
    }
    const reports = await res.json()
    return json(200, { reports })
  } catch {
    return json(502, { error: 'Could not reach the database.' })
  }
}

// ── Comment thread + commit refs (0030) ────────────────────────────────────
// Sub-resources of a ticket, addressed by the ticket's human number. A request
// opts in with { resource: 'comment' | 'commit' }; without it the handlers act
// on the ticket itself (unchanged).

const SHA_RE = /^[0-9a-f]{7,40}$/i

/** Validate a sub-resource create body; returns the row to insert, or an error. */
function pickThread(resource: string, body: Fields): { table: string; row: Fields } | { error: string } {
  const num = body.ticket_number
  if (typeof num !== 'number' || !Number.isInteger(num) || num <= 0) {
    return { error: 'A ticket number is required.' }
  }
  if (resource === 'comment') {
    const text = typeof body.body === 'string' ? body.body.trim() : ''
    if (!text) return { error: 'Write something first.' }
    if (text.length > MAX_TEXT) return { error: 'That comment is too long.' }
    // The in-app author is always the owner; the CLI stamps its own via the
    // service key, so we don't trust a client-supplied author here.
    return { table: 'ticket_comments', row: { ticket_number: num, author: 'you', body: text } }
  }
  if (resource === 'commit') {
    const sha = typeof body.sha === 'string' ? body.sha.trim() : ''
    if (!SHA_RE.test(sha)) return { error: 'Enter a commit SHA (7–40 hex characters).' }
    const subject = typeof body.subject === 'string' && body.subject.trim() ? body.subject.trim().slice(0, 300) : null
    return { table: 'ticket_commits', row: { ticket_number: num, sha, subject } }
  }
  return { error: 'Unknown resource.' }
}

export const onRequestPost: Handler = async ({ request, env }) => {
  const gate = await requireAdmin(request, env)
  if (!gate.ok) return json(gate.status, { error: gate.error })

  const body = await readBody(request)
  if (!body) return json(400, { error: 'Invalid JSON body.' })

  // A comment or commit on a ticket, rather than the ticket itself.
  if (typeof body.resource === 'string') {
    const picked = pickThread(body.resource, body)
    if ('error' in picked) return json(400, { error: picked.error })
    try {
      const res = await rest(env, `${picked.table}?select=*`, {
        method: 'POST',
        headers: { prefer: 'return=representation,resolution=merge-duplicates' },
        body: JSON.stringify(picked.row),
      })
      if (!res.ok) {
        const detail = await res.text().catch(() => '')
        if (detail.includes('23503')) return json(400, { error: 'There’s no ticket with that number.' })
        if (detail.includes('ticket_comments') || detail.includes('ticket_commits')) {
          return json(400, { error: 'Comments/commits need the 0030_ticket_threads.sql migration.' })
        }
        return json(502, { error: 'Could not save that.', detail: detail.slice(0, 300) })
      }
      const rows = (await res.json()) as unknown[]
      return json(200, { ok: true, row: rows[0] ?? null })
    } catch {
      return json(502, { error: 'Could not reach the database.' })
    }
  }

  const picked = pickFields(body)
  if ('error' in picked) return json(400, { error: picked.error })
  const fields = picked.fields
  if (!fields.title) return json(400, { error: 'A title is required.' })
  // Your own tickets start at Planned — they have no "Reported" stage.
  if (!fields.status || fields.status === 'reported') fields.status = 'planned'

  try {
    const res = await rest(env, 'bug_reports?select=*', {
      method: 'POST',
      headers: { prefer: 'return=representation' },
      body: JSON.stringify({ ...fields, source: 'owner' }),
    })
    if (!res.ok) {
      const detail = await res.text().catch(() => '')
      const friendly = linkError(detail)
      if (friendly) return json(400, { error: friendly })
      return json(502, { error: 'Could not add the ticket.', detail: detail.slice(0, 300) })
    }
    const rows = (await res.json()) as unknown[]
    return json(200, { ok: true, report: rows[0] ?? null })
  } catch {
    return json(502, { error: 'Could not reach the database.' })
  }
}

export const onRequestPatch: Handler = async ({ request, env }) => {
  const gate = await requireAdmin(request, env)
  if (!gate.ok) return json(gate.status, { error: gate.error })

  const body = await readBody(request)
  if (!body) return json(400, { error: 'Invalid JSON body.' })
  if (typeof body.id !== 'string' || !body.id) return json(400, { error: 'A ticket id is required.' })
  const picked = pickFields(body)
  if ('error' in picked) return json(400, { error: picked.error })
  if (Object.keys(picked.fields).length === 0) return json(400, { error: 'Nothing to update.' })

  try {
    const res = await rest(env, `bug_reports?id=eq.${encodeURIComponent(body.id)}`, {
      method: 'PATCH',
      headers: { prefer: 'return=minimal' },
      body: JSON.stringify({ ...picked.fields, updated_at: new Date().toISOString() }),
    })
    if (!res.ok) {
      const detail = await res.text().catch(() => '')
      const friendly = linkError(detail)
      if (friendly) return json(400, { error: friendly })
      return json(502, { error: 'Could not update the ticket.', detail: detail.slice(0, 300) })
    }
    return json(200, { ok: true })
  } catch {
    return json(502, { error: 'Could not reach the database.' })
  }
}

export const onRequestDelete: Handler = async ({ request, env }) => {
  const gate = await requireAdmin(request, env)
  if (!gate.ok) return json(gate.status, { error: gate.error })

  const body = await readBody(request)
  if (!body || typeof body.id !== 'string' || !body.id) return json(400, { error: 'An id is required.' })

  // Deleting a comment or commit rather than a whole ticket.
  const table =
    body.resource === 'comment' ? 'ticket_comments' : body.resource === 'commit' ? 'ticket_commits' : 'bug_reports'

  try {
    const res = await rest(env, `${table}?id=eq.${encodeURIComponent(body.id)}`, {
      method: 'DELETE',
      headers: { prefer: 'return=minimal' },
    })
    if (!res.ok) {
      const detail = await res.text().catch(() => '')
      return json(502, { error: 'Could not delete that.', detail: detail.slice(0, 300) })
    }
    return json(200, { ok: true })
  } catch {
    return json(502, { error: 'Could not reach the database.' })
  }
}
