# Supabase Setup Checklist (Phase 0 — Auth)

Do these once. When you're done, you'll have a **Project URL** and **anon key** to drop in,
and Discord + Google sign-in enabled. The app code is already wired for it.

> Placeholder used below: `<REF>` = your project ref (the part before `.supabase.co`).

## 1. Create the Supabase project
1. https://supabase.com → **New project**.
2. Name it (e.g. `dnd-codex`), pick a **region near you**, set a DB password (save it somewhere).
3. Wait ~2 min for it to provision.
4. **Settings → API** → copy two values:
   - **Project URL** → `https://<REF>.supabase.co`
   - **anon public** key (this one is safe in the browser)

## 2. Set the auth URLs (so OAuth redirects back to your app)
**Authentication → URL Configuration:**
- **Site URL:** your live app URL (the live app is `https://app.squonkstable.com`)
- **Redirect URLs** — add all you use:
  - `http://localhost:5173` (local dev)
  - `https://app.squonkstable.com/**` (the live app's custom domain)
  - `https://dndcodex.pages.dev` (the original address, until it is retired)

## 3. Enable Discord
1. https://discord.com/developers/applications → **New Application**.
2. **OAuth2** → copy **Client ID** and **Client Secret**.
3. Under **OAuth2 → Redirects**, add: `https://<REF>.supabase.co/auth/v1/callback`
4. In Supabase → **Authentication → Providers → Discord** → toggle on, paste **Client ID** + **Secret**, save.

## 4. Enable Google
1. https://console.cloud.google.com → create/select a project.
2. **APIs & Services → OAuth consent screen** → configure (External; app name; your email). Add yourself as a test user if it asks.
3. **APIs & Services → Credentials → Create credentials → OAuth client ID → Web application**.
4. **Authorized redirect URIs**, add: `https://<REF>.supabase.co/auth/v1/callback`
5. Copy **Client ID** + **Client Secret**.
6. In Supabase → **Authentication → Providers → Google** → toggle on, paste them, save.

## 5. Give the app the keys
Two places need `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`:

**Local dev** (so we can test here):
```
cp .env.example .env
# then edit .env with your Project URL + anon key
```

**Cloudflare Pages** (so the live site works):
- Pages project → **Settings → Environment variables** → add both vars (Production, and Preview if you want) → **redeploy**.

## Done?
Once `.env` is filled in (or you paste me the URL + anon key — the anon key is publishable, not a secret),
I'll restart the dev server and we'll verify a real Discord/Google sign-in end to end. Then on to
**Phase 1 (profiles)**.

---

# Migrations (SQL Editor)

Run each file in `supabase/migrations/` once, in order, via **Supabase → SQL Editor → New query → Run**.
The "destructive operation" banner is just the `drop policy if exists` / `drop trigger if exists`
guards — safe to run. Re-running any file is idempotent.

| File | What it adds |
|------|--------------|
| `0001_profiles.sql` | `profiles` table + auto-create trigger |
| `0002_membership.sql` | cloud `campaigns` + `campaign_members` + `join_campaign()` |
| `0003_shares.sql` | `shares` inbox table |
| `0004_realtime.sql` | live updates for `shares` |
| `0005_records.sql` | **Phase 3:** the `records` sync mirror + live updates |
| `0051_profiles_scoped_read.sql` | **Security H4:** `profiles` are readable only by their owner and people who share a campaign (`shares_campaign_with_me`); new users with no provider name get `Player`, never an email; `is_member_me` / `is_owner_me` helpers. Checks: `supabase/tests/profiles_rls.sql` |

# Phase 3 — full campaign sync

After running `0005_records.sql`, every campaign you own is mirrored to the cloud and follows your
account across devices. Nothing else to configure — sign in and it just works.

**How it works (plain version):**
- Your browser (IndexedDB) stays the source of truth. The cloud `records` table is a JSONB mirror —
  one row per entity (session, NPC, note, …), stamped with a server time.
- On sign-in the app pulls down every campaign your account owns (creating any that aren't on this
  device yet) and backs up any local campaigns that weren't in the cloud.
- Edits push automatically ~1s after you make them; other devices get them live (Realtime) or within
  a minute. Conflicts resolve last-write-wins per record.
- Players still only receive **shares** (curated quests/notes) — the `records` mirror is **owner-only**
  (Row-Level Security), so nobody sees your full notebook.

**Test it end to end:**
1. Sign in on this browser. The sidebar (under your name) should show **“☁️ Synced N campaigns • just now.”**
2. In Supabase → **Table editor → records**, confirm rows appear (kind = campaign/session/npc/…).
3. Open the app in a **different browser or a private window**, sign in with the **same account** →
   your campaigns and all their contents appear, no import needed.
4. Edit something in one window; within a second or two it shows up in the other.

**Known limitation:** deleting a whole campaign is **not** auto-propagated to your other devices (a
delete on one device may be undone by another re-uploading it). This is deliberate — silently deleting
across devices on a stale/empty cloud read is too risky. Records (sessions, NPCs, notes, links) *do*
delete everywhere. Full campaign-delete propagation is a later refinement.

`0024_security_lints.sql` — revokes `anon` EXECUTE on the SECURITY DEFINER functions and pins
`touch_records_updated_at`'s search_path (clears the Supabase security-advisor warnings). Run it like the others.

`0041_daily_duel_tally.sql` — the Daily Duel win-rate tally (T-66). Its three RPCs
(`record_duel_result`, `get_duel_lean`, `get_duel_stats`) are **deliberately callable by `anon`**, because the
Daily Duel is public and signed-out. The tables have RLS on and no policies, so only those validated functions
can touch rows. The security advisor may flag them; that's intentional.

**Dashboard-only setting:** Authentication → Sign In / Providers → Email → enable *Leaked password
protection*. (Needs Supabase Pro; the app only uses OAuth sign-in, so it has no practical effect here.)

## Battle map library (migration 0042)

The battle map library stores published maps in the public `battlemap-library` bucket and
their details in `battle_map_templates`. Anyone, signed in or not, can read published rows
and download the images; only accounts listed in `library_publishers` can write.

To add the publisher after running migration 0042, run this once in the SQL Editor, as its own
statement, with your sign-in email in place of the placeholder:

```sql
insert into public.library_publishers (user_id)
select id from auth.users where lower(email) = lower('<owner email>');
```

Check usage once a month, because public images count toward the free plan's egress and
storage allowances:

1. In the Supabase dashboard, open **Settings** > **Usage**.
2. Compare **Egress** and **Storage size** with the plan limits shown there. The limits
   change, so use the dashboard's numbers, not a number copied into this file.
3. If egress passes about 70% before month end, lower the WebP quality for new maps or move
   the images to a service without egress fees.
