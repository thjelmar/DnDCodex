# Hub notes

Durable facts for whoever runs the project. The Hub is a Claude session on the
home PC (`tyler-officepc`). The Mac is retired, so these notes live in the repo
instead of in Claude's memory. Keep this file short.

## Setup on the PC

- Clone: `E:\Code\DnDCodex`. App: `dnd-codex\`. Node 26.14.0 LTS.
- Ticket key: `.env.tickets` (gitignored; never print it). Put it where
  `dnd-codex/scripts/tickets.mjs` looks: `dnd-codex\.env.tickets`.
- `.git\hooks\pre-push` blocks pushes to `main` unless `ALLOW_MAIN_PUSH=1`.
  The `release` skill says when to set it.

## State

- `main` = `6a8c525` (second release on 2026-12-14: T-208 to T-214, PRs #278
  to #285). Checks: typecheck, build, full e2e (1136 passed, 21 skipped) on the
  exact released code. Read-only audit ran (T-212 archives a removed player's
  campaign): no blockers. Previous release: `c8ca9b9`.
- `dev` = `main` plus this notes file.
- Releases run in the current Hub session; after one, the Hub archives its
  workers and then itself.
- What's New: the owner reads and approves every draft before it's committed.
- Tickets access: the live server also accepts the private Cloudflare secret
  `TICKETS_ADMIN_EMAIL` (T-169). The owner added it and confirmed access on
  2026-12-09.
- The dev site and previews have no sign-in by design. Multi-account tests run
  on the live site; T-173 (sign-in on dev) is parked at low priority.
- No `task/` branches are open.

## Next

- Check on the live site with a second account: **Remove** and **New invite
  code** in Invite players (T-212). Never tried with real accounts or an iPhone.
- Check on the owner's iPhone: the World notes board and tag labels.
- Audit follow-ups from T-212, all low, no tickets yet: a deleted campaign tells
  players they were removed; a removed player keeps the calendar link; the
  membership check could run after sync instead of alongside it.
- Owner dashboard checks still unconfirmed: Supabase Email sign-in setting, and
  the Cloudflare rate limit on the bug report form.
- 2026-12-14 release: the owner confirmed the iPad looks good (T-203, T-205).
  Still to check on the live site: a signed-in player sees the DM's links
  (T-202), the signed-out home page (T-204), and no console policy warning for
  `beacon.min.js` (T-206).
- Audit note on T-202: a DM with an unshared campaign sends a links save the
  database rejects on each Overview load. Harmless; no ticket yet.
- Owner checks on the live site after the 2026-12-10 release: T-187 on an
  iPhone (damage inside tokens, short names, full name on tap), player and DM pings both
  ways, player-to-player pings, live token drags (hidden tokens and fog stay
  hidden), DM reload keeps the live session and initiative, and an idle
  sign-out shows **Sign in** instead of "doesn't exist".
- T-178 trade-off the owner accepted: after a lost sign-in, cached campaigns
  stay in that browser until the next sign-in. Why the live sign-in dropped
  after about 6 minutes is unknown; check Supabase Auth logs if it recurs.
- T-196 (hook after early return in `EditChrome.tsx`) is a follow-up of T-176.
- Release audit follow-ups, owner wants them looked at: T-198 (shared computer
  keeps cache after lost sign-in), T-199 (high: account switch wipe failure
  leaves old cache visible), T-200 (old campaigns flash on account switch),
  T-201 (DM cursor hints a hidden token's drag path).
- Other playtest findings: T-183 to T-194 (follow-ups of T-172).
- T-179, T-180 and T-182 need a design pass first (maybe a migration).
- The owner may delete T-114 and T-157 (dummy reports) on the Tickets page.
- The owner still needs to check T-165, T-115, T-171, T-146 and T-175 on an
  iPhone on the live site.

## Open items

- T-133 step 2 (DM wall tool) needs a migration. T-133 stays in Testing.
- T-62, T-124, T-113 and T-151 to T-154 are In progress with no live session.
  Ask the owner before reviving any of them.
- Known flakes: T-195 (`backup-reminder.spec.ts:110`, webkit),
  `editor-webkit-race`. Rerun alone before blaming a change.
