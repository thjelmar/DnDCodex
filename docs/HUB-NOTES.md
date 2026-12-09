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

- `main` = `8741a91` (released 2026-12-09: T-115, T-133 step 1, T-165, T-166,
  T-167, T-169, T-170).
- `dev` = `main` plus this notes file.
- Tickets access: the live server also accepts the private Cloudflare secret
  `TICKETS_ADMIN_EMAIL` (T-169). The owner added it and confirmed access on
  2026-12-09.
- No worker sessions, extra worktrees or `task/` branches are open.

## Next

- Highest open ticket: T-171 (flaky side-menu test, medium). Then the planned
  medium tickets in `tickets list`.
- The owner may delete T-114 and T-157 (dummy reports) on the Tickets page.
- The owner still needs to check T-165 and T-115 on an iPhone on the live site.

## Open items

- T-133 step 2 (DM wall tool) needs a migration. T-133 stays in Testing.
- T-171: `campaign-shell.spec.ts:160` fails often, on `main` too.
- `docs/PC-HUB-HANDOFF.md` and `docs/PC-HUB-START-PROMPT.txt` are untracked in
  the main clone. Ask the owner whether to keep, commit or recycle them.
- T-62, T-124, T-113 and T-151 to T-154 are In progress with no live session.
  Ask the owner before reviving any of them.
- Known flakes: T-146, T-72, T-171, `editor-webkit-race`. Rerun alone before
  blaming a change.
