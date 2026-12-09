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
- `dev` = `main` plus this notes file.
- Tickets access: the live server also accepts the private Cloudflare secret
  `TICKETS_ADMIN_EMAIL` (T-169). The owner added it and confirmed access on
  2026-12-09.
- The dev site and previews have no sign-in by design. Multi-account tests run
  on the live site; T-173 (sign-in on dev) is parked at low priority.
- Open session: the T-172 playtest (idle, done). No `task/` branches are open.

## Next

- Playtest findings are T-176 to T-194 (follow-ups of T-172). The Hub recommends
  making the game-breaking bugs the next batch: T-176 (player crash), T-177
  (session ends on reload), T-178 (idle DM signed out), T-181 (pings).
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
