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

- `main` = `b96fcd3` (second release on 2026-12-09: T-171, T-146, T-72,
  T-174, T-175, PRs #263 to #266). The first release that day was `8741a91`.
- `dev` = `main` plus PRs #267 (T-176), #268 (T-177, T-178) and #269
  (T-181), merged 2026-12-09 (`ebd8ce5`), and #270 (T-187 token labels),
  merged 2026-12-10 (`64654b0`), and #271 (T-197 demo hidden enemies,
  `18333be`; owner tested the preview). All six tickets are in Testing.
  Merged `dev` type-checks and builds; the full e2e suite wasn't run.
- Tickets access: the live server also accepts the private Cloudflare secret
  `TICKETS_ADMIN_EMAIL` (T-169). The owner added it and confirmed access on
  2026-12-09.
- The dev site and previews have no sign-in by design. Multi-account tests run
  on the live site; T-173 (sign-in on dev) is parked at low priority.
- No `task/` branches are open.

## Next

- Next release ships T-176, T-177, T-178, T-181, T-187, T-197. Run the full e2e
  suite first. The owner checks T-187 (damage inside tokens, short names,
  full name on tap) on an iPhone.
  After release the owner checks on the live site: player and DM pings both
  ways, player-to-player pings, live token drags (hidden tokens and fog stay
  hidden), DM reload keeps the live session and initiative, and an idle
  sign-out shows **Sign in** instead of "doesn't exist".
- T-178 trade-off the owner accepted: after a lost sign-in, cached campaigns
  stay in that browser until the next sign-in. Why the live sign-in dropped
  after about 6 minutes is unknown; check Supabase Auth logs if it recurs.
- T-196 (hook after early return in `EditChrome.tsx`) is a follow-up of T-176.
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
