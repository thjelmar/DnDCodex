# Bug Reports — setup checklist

A "Report a bug" button (sidebar footer) opens a dialog. On submit, the app POSTs
to a Cloudflare Pages Function at `/api/bug-report`, which:

1. Stores the report in the Supabase `bug_reports` table (service role — bypasses
   RLS; the table has no client-facing policies, so nothing is exposed in-app).
2. Emails it to you via Resend.

Auto-attached to every report: the description, the reporter's optional email
(prefilled with the account email when signed in), the current route, the browser
user-agent, the deployed commit (`CF_PAGES_COMMIT_SHA`), and any recent client-side
errors captured by the in-app error log.

The function only runs on the deployed site (or under `wrangler pages dev`), so a
`Server error (404)` when submitting from the local Vite dev server is expected.

## One-time setup

### 1. Run the migration
In Supabase → SQL Editor, run `supabase/migrations/0009_bug_reports.sql`.
(Creates `public.bug_reports`, RLS enabled, no policies — service-role only.)

### 2. Create a Resend account + API key
- Sign up at https://resend.com with the inbox you want reports delivered to.
- Create an API key (Dashboard → API Keys).
- No custom domain needed to start: Resend's test sender
  `onboarding@resend.dev` can email **your own** signup address. To send to a
  different inbox later, verify a domain in Resend and set `BUG_REPORT_FROM`.

### 3. Get a Supabase secret key
Supabase → Project Settings → **API Keys** → **Secret keys** → **Create new secret
key** (an `sb_secret_…` value, shown once). This is the modern replacement for the
legacy `service_role` key — same full DB access, and it bypasses RLS. (The old
`service_role` under the Legacy tab still works, but new keys are the way forward,
matching the `sb_publishable_…` key the app already uses.) This is powerful — it
only ever lives in the Cloudflare Function env, never in the client bundle. The
function passes it as both the `apikey` and `Authorization: Bearer` header, so no
code change is needed regardless of which you use.

### 4. Set Cloudflare Pages environment variables
Cloudflare → Pages project → Settings → Environment variables → **Production**
(add to Preview too if you want it there). These are separate from the `VITE_`
build vars and are read server-side by the function:

| Variable | Value |
| --- | --- |
| `RESEND_API_KEY` | your Resend API key |
| `BUG_REPORT_TO` | the inbox that receives reports (your email) |
| `TICKETS_ADMIN_EMAIL` | *(optional, add it as **Secret**)* the email of the account you sign in to the app with. That account can open `#/tickets`. Only the server reads it, and it's never used to send or receive bug reports |
| `BUG_ADMIN_EMAIL` | *(optional)* another account that can open `#/tickets`. Without it, the app uses the address in `BUG_REPORT_TO` |

None of these variables reach the browser: only names that start with `VITE_`
are built into the site. A **Secret** variable is also hidden in the Cloudflare
dashboard after you save it.
| `SUPABASE_SERVICE_ROLE_KEY` | the `sb_secret_…` (or legacy service-role) key from step 3 |
| `BUG_REPORT_FROM` | *(optional)* e.g. `D&D Codex <bugs@yourdomain>`; defaults to `onboarding@resend.dev` |
| `SUPABASE_URL` | *(optional)* defaults to the project URL baked into the function |

If `SUPABASE_SERVICE_ROLE_KEY` is absent the email still sends; storage is just
skipped. If `RESEND_API_KEY` or `BUG_REPORT_TO` is absent the endpoint returns a
500 ("Email is not configured on the server").

### 5. Deploy
Push to `main`. Cloudflare auto-detects the `functions/` directory and deploys the
endpoint alongside the site — no `wrangler.toml` needed.

## Viewing reports
- **Email:** arrives at `BUG_REPORT_TO`, subject `🐛 Bug report: <first line>`,
  with `reply_to` set to the reporter's email when provided.
- **Backlog:** the in-app Tickets page (`#/tickets`), the `npm run tickets` CLI,
  or Supabase → Table editor → `bug_reports`. See [TICKETS.md](TICKETS.md).
