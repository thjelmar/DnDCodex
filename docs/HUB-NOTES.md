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

- `main` = `c925b13`, tagged `v1.1` locally (2026-12-16: T-230 to T-234 and
  T-236 to T-238, PRs #298 to #304, migration 0058 which the owner ran; its
  access test passed). Checks: typecheck, build, script tests (54), full e2e
  (1226 passed, 23 skipped). Read-only audit: ship, no blockers (T-239, T-240,
  comment on T-199). Previous release: `6d6e1d3` (`v1.0`).
- Release versions are local git tags; name the next Hub after the next one
  (`v1.2`).
- The owner has a test checklist page (a private artifact): add items after
  merges, read notes before a release, clear after it.
- The owner still needs to check on the live site: My maps and pins syncing
  between devices, and that players don't see a map added from My maps until
  it's shown. Older checks still open: Manage > Upload with the Credits box,
  and the door zoom for players and in phone full-screen. `docs/DEMO.md`
  doesn't mention the two new demo maps yet.
- A release gets its own Hub session; after one, the Hub offers to archive its
  workers.
- What's New: the owner reads and approves every draft before it's committed.
- Tickets access: the live server also accepts the private Cloudflare secret
  `TICKETS_ADMIN_EMAIL` (T-169). The owner added it and confirmed access on
  2026-12-09.
- The dev site and previews have no sign-in by design. Multi-account tests run
  on the live site; T-173 (sign-in on dev) is parked at low priority.
- No `task/` branches are open.

## v1.2 released (2026-12-18)

- `main` is `228783e`, tag `v1.2`. Shipped T-199 and T-239 to T-262: battle map
  walls, doors, fog, lighting and animation, world map changes, the demo lodge map,
  and account data fixes. SQL 0059 and 0060 have run.
- Checks: typecheck, build, script tests, 1292 e2e passed (chromium and webkit),
  23 skipped. Deeper audit: no blockers; follow-ups are T-264.
- Owner checks on the live site: the "After the release" items on the checklist.
- Open: T-263 (backup leaves out My characters), T-264.

## v1.3 released (2026-12-21)

- `main` is `5a20c2a`, tag `v1.3` (local tag). Shipped T-264, T-265 to T-267, T-269 to T-277, T-279 to T-283:
  one side menu, shared dice and tap to roll, multi-floor battle maps (import every
  level of a .dd2vtt as a floor), the Game Master's read-only view of each player's
  character, Upcoming and Past sessions, thin scrollbars, and the v1.2 audit fixes.
  SQL 0061 (shared_characters) has run.
- Checks: typecheck, build, 169 script tests, 1355 e2e passed (chromium and webkit),
  23 skipped; one known flake (`backup-reminder.spec.ts:110`, webkit) passed on rerun.
  Deeper audit: no blockers; optional follow-up is T-284.
- Owner checks on the live site: the "After the release" items on the checklist.
- Skipped on purpose: T-278 (`typecheck:e2e` needs @types/node and about 35 spec fixes).
- Open: T-263, T-268 (draw on map), T-278, T-284.

## v1.4 released (2026-12-28)

- `main` is `f081a4b`, tag `v1.4` (local tag). Shipped T-268, T-284, T-290 to
  T-302, T-305 and T-207: drawing on battle maps, longer invite codes, account,
  calendar link and map file cleanup. SQL 0064 and 0065 have run.
- Checks on `03e8204`: typecheck, build, 192 script tests, 1389 e2e passed, 23
  skipped, 2 failed (an out-of-date dice test, fixed in PR 363 and passing; a
  known flake, T-306). Deeper audit: passed with notes, no blockers.
- Owner checks on the live site: the "After the release" items on the checklist.

## v1.5 released (2026-12-29)

- `main` is `975c36f`, tag `v1.5` (local tag). Shipped T-263, T-285, T-286,
  T-289, T-304, T-308, T-313 and T-316. SQL 0066 has run.
- Checks on `62799dd`: typecheck, build, 192 script and 24 bot tests, 1475 e2e
  passed, 23 skipped, 2 failed (a test-only fault in
  `battlemap-phone.spec.ts:253` after T-286, and known T-235). Audit: passed
  with notes, no blockers.
- Voice setup is finished (2026-12-30): Pi updated, Public Bot on, campaign
  linked with a code, speaking highlight works, `VOICE_ROSTER_CAMPAIGNS`
  removed from Cloudflare.
- The owner is pausing updates after v1.5; no v1.6 date.

## v1.5.1 released (2026-12-29)

- `main` is `83e92ff`, tag `v1.5.1` (local tag). Shipped T-319: the side menu's
  app buttons are icons only on computers again. Layout only.
- Checks: typecheck, build and 217 targeted tests; the full e2e suite was
  skipped with the owner's OK. No What's New entry.

## v1.5.2 released (2026-12-30)

- `main` is `118ca53`, tag `v1.5.2` (local tag). Emergency patch T-317: Vite 6.4.6
  and semver 6.3.2 (PR #376). Build tools only; no What's New entry, no Pi update.
- Checks: typecheck, build, 192 script tests, full e2e 1479 passed, 23 skipped.
  No deeper audit (no case applied). Not checked on a real iPhone.
- Open follow-ups: T-321 (flaky phone test), T-322 (development server open to the
  network), T-323 (blank page after a deploy). `site/` keeps 5 audit findings.

## v1.5.3 released (2026-12-30)

- `main` is `8df2c63`, tag `v1.5.3` (local tag). Shipped T-323: a missing file
  under `/assets/` answers 404, so a browser no longer keeps the app page under
  a file address during a release (PR #377). No What's New entry.
- Checks: typecheck, build, 194 script tests, e2e 1478 passed, 23 skipped, 1
  failed: known flake T-318 (`battlemap-phone.spec.ts:253`), passed 2 of 4 alone.
  No deeper audit (no case applied). Checked live: 404 for a missing file.
- Open: T-321, T-322, T-324.

## Next

- Check on the live site with a second account: **Remove** and **New invite
  code** in Invite players (T-212). Never tried with real accounts or an iPhone.
- Check on the owner's iPhone: the World notes board and tag labels.
- More follow-ups are in the private `.tickets/release-followups.md` on the PC.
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
  T-226 (`door-edge-cases.spec.ts:140`, chromium), `editor-webkit-race`. Rerun alone before blaming a change.
