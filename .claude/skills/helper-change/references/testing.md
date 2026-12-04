# Testing Squonk's Table

All commands run in `dnd-codex/`.

| Command | What it checks | When |
| --- | --- | --- |
| `npm run typecheck` | TypeScript | Every step, and before the PR |
| `npm run build` | Vite production build | Before the PR |
| `npx playwright test e2e/<file>.spec.ts` | One e2e file | Per step, for the flow you changed |
| `npm run e2e` | Whole Playwright suite (local, the 2 sync tests skip) | Once before the PR if UI flows changed; always in a release |
| `npm run e2e:live` | Sync tests against a local Supabase stack | Sync, delete, or Supabase changes |

## Setup gotchas

- A fresh worktree or clone needs `npm ci` and `npx playwright install`
  before e2e runs.
- npm 11 warns that esbuild's install script isn't approved. The build works
  without it. Leave it unapproved, and don't commit an `allowScripts` entry.

## Known flake

- `e2e/player-landscape.spec.ts:158` fails now and then (T-146). Rerun it once
  on its own. If it passes alone, note it in the report and move on; the owner
  has approved shipping past this one flake. Any other failure blocks.

## Live sync tests (Mac)

1. `colima start`
2. `supabase start -x studio,imgproxy,edge-runtime,logflare,vector,mailpit,supavisor`
3. `npm run e2e:live`. The script refuses any non-loopback host, so it can
   never touch production. The first run after a cold start can fail; rerun.
4. `supabase stop`

## Phone checks

Playwright's WebKit is not real Safari. For UI or touch changes, the Hub checks
the preview in the iOS Simulator (`review-pr` skill), and Home Screen
(standalone) behavior is checked on the owner's iPhone.
