# End-to-end tests

Browser tests for the core flows, run with [Playwright](https://playwright.dev) in Chromium. One spec (`editor-webkit-race.spec.ts`) runs in WebKit, Safari's engine.

```bash
cd dnd-codex
npm install            # once, to get @playwright/test
npx playwright install chromium webkit   # once per Playwright version (webkit is for one spec)
npm run e2e
```

`npm run e2e` starts its own Vite dev server on port 5174 (`reuseExistingServer` is
off, so a server you already run never gets picked up). That server always gets a
placeholder Supabase config (`e2e-placeholder.supabase.co`). No real keys are read or
needed. The fixtures in `fixtures.ts` abort every request to `*.supabase.co` and record
it.

## What runs

| File | Covers | Needs |
| --- | --- | --- |
| `core-flows.spec.ts` | Create a campaign, a session, and a battle map (the live scene the DM shows players). Reload and check they persist. | Nothing. Local only. |
| `demo-isolation.spec.ts` | Demo mode makes zero `supabase.co` requests. Each demo surface is checked with `performance.getEntriesByType('resource')`. A positive control confirms the check can see a Supabase request. | Nothing. Local only. |
| `editor-webkit-race.spec.ts` | The demo Overview must load without the rich-text editor crash (T-71). It loads the Overview 40 times from fresh contexts in WebKit, because Chromium's timing hides the race. | Nothing. Local only. Needs `npx playwright install webkit`. |
| `signed-out-run-mode.spec.ts` | Signed out, Run mode makes no `live_sessions` request (T-53). | Nothing. Local only. |
| `daily-duel-tally.spec.ts` | Daily Duel tally (T-66): `record_duel_result`, `get_duel_lean` and `get_duel_stats` validation, per-device dedupe, hidden rows, persisted lean. Needs migration 0041 applied to the local DB. | A local Supabase stack. Skipped in `npm run e2e`. |
| `overview-layout-saved.spec.ts` | Saved Overview layout (T-88): order and widths honored after a reload, Tab order equals visual order, phone stays one column, stale or newer layouts repaired on read, Reset, the editor is not remounted, the demo stays local. | Nothing. Local only. |
| `overview-layout-sync.spec.ts` | The saved layout reaches `user_records` as one record, Reset sends a tombstone, and a layout from another device is pulled. | A local Supabase stack. Skipped in `npm run e2e`; run with `npm run e2e:live`. |
| `sync-repair.spec.ts` | Sync delete (a deleted record must not come back) and Repair sync (restores a missing live record). | A local Supabase stack. Skipped in `npm run e2e`; run with `npm run e2e:live`. |

## Phone profiles

The `iphone` (iPhone 14, WebKit) and `android` (Pixel 7, Chromium) projects run the phone specs
with touch, mobile mode, the phone's pixel density and its user agent. Run them alone with
`npx playwright test --project=iphone --project=android`.

- `PHONE_SPECS` in `playwright.config.ts` lists the specs. Add a new phone spec there.
- Tag a computer or tablet case in one of those specs `@not-phone`; the phone projects skip it.
- Most specs set their own window size, which replaces the device's screen size.
  `device-screen.phone.ts` never does, so it runs at the real profile size.
- These are emulations, not real phones. They don't cover iOS Safari's toolbars or real notches.

## Live sync tests

`sync-repair.spec.ts` checks sync delete (T-14) and Repair sync (T-29) against a real
Supabase backend. `npm run e2e` skips them. Run them against a **local** Supabase stack:

```bash
brew install supabase/tap/supabase colima docker   # once
colima start                                       # once per boot; starts Docker
cd dnd-codex
supabase start -x studio,imgproxy,edge-runtime,logflare,vector,mailpit,supavisor
npm run e2e:live
supabase stop                                      # when you're done
```

`supabase start` applies every file in `supabase/migrations/`. `npm run e2e:live`
(`scripts/e2e-live.mjs`) reads the stack's URL and keys from `supabase status`, passes
them to Playwright as environment variables, and starts the dev server pointed at the
local stack. No key is written to a file or printed.

- The script and `playwright.config.ts` refuse any backend that isn't on `127.0.0.1`,
  `localhost`, or `[::1]`. Never point these tests at a real project.
- To use a different local backend, set `E2E_SUPABASE_URL`, `E2E_SUPABASE_ANON_KEY`, and
  `E2E_SUPABASE_SERVICE_KEY` (names only here; set the values in your shell).
- The app signs in with OAuth only, so each test creates a throwaway user through the
  auth admin API, signs it in with a password grant, and injects the session into the
  browser's `localStorage`. After each test the user and its campaigns are deleted.
- The delete test holds writes to `records` so the tombstone stays in the outbox while a
  pull runs. The repair test removes a record from IndexedDB only, then clicks **Repair
  sync**.

## Found while writing the tests

With a backend configured, Run mode read `live_sessions` from Supabase even while
signed out. The fixtures abort the request, so the core-flow test passed anyway.
`signed-out-run-mode.spec.ts` caught it (T-53). `useLiveSession` now skips the read
until there is a session token. Demo mode was never affected: `demo-isolation.spec.ts`
checks it.
