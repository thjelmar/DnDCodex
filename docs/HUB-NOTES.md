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
- Releases run in the current Hub session; after one, the Hub archives its
  workers and then itself.
- What's New: the owner reads and approves every draft before it's committed.
- Tickets access: the live server also accepts the private Cloudflare secret
  `TICKETS_ADMIN_EMAIL` (T-169). The owner added it and confirmed access on
  2026-12-09.
- The dev site and previews have no sign-in by design. Multi-account tests run
  on the live site; T-173 (sign-in on dev) is parked at low priority.
- No `task/` branches are open.

## v1.2 in progress (on `dev`, 2026-12-17)

- Merged into `dev`, in Testing, not on `main`: T-241 to T-244 (world map pan,
  Add pins toggle, detail map back arrow), T-245 design doc
  (`dnd-codex/docs/design-exploration/battle-map-lighting.md`), T-246 Dungeondraft
  import, T-247 wall and door editor, T-251 animated doors, T-252 wall editor keys,
  T-253 part 1 (door art in the DM view, PR #314).
- On hold: PR #315 (T-253 part 2, players see door art). It needs migration
  `0059_scene_door_art.sql`. Don't merge it until the owner says 0059 ran.
  Supabase was down on 2026-12-17, so the owner hadn't run it yet.
- Next stages of the walls and lighting project: T-248 automatic fog (a door
  must cut an opening in the wall for sight), T-249 lighting and vision (needs a
  migration), T-250 animation. The whole set ships as one release.
- Owner checks still open: all of the above on an iPhone, and the door swing
  direction (`dnd-codex/src/lib/doorArt.ts`, flip the sign if a door swings
  outward).
- The `--panel` CSS variable is undefined, so the battle map `.bm-trail` and
  `.bm-door-note` bars are never tinted. No ticket yet.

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
