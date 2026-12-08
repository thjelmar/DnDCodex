# `verify` and `ship` commands (design)

Status: awaiting owner approval. Size: project (two scripts, tests, one skill proposal). Nothing is built.

This is "option 2" from `2026-12-08-hub-default-design.md`.

## Intent and why

Workers read long skills and long tool output to check a PR. Merging and releasing take several manual steps, and each is a chance to skip a rule. The owner wants:

- `verify`: one command, one short report.
- `ship`: one confirmed step to merge, and one to release.

The merge and release rules don't change: the owner's yes, "release" for `main`, the owner runs SQL.

## Goals

- `npm run verify` prints a report of at most about 25 lines: pass or fail per check, the first lines of each failure, the preview address, and the paths of files it made.
- `verify` uses ordinary tools only. No Claude calls, no network except `gh` and `npm audit`.
- `ship merge <pr>` and `ship release` each print what will happen, then wait for a typed confirmation.
- Both scripts have tests that run offline.

## Non-goals

- No dashboard, no service, no new dependencies in the app. Scripts use Node built-ins only.
- `verify` doesn't replace review: it can't judge design or look at the screen.
- `ship` doesn't write What's New entries or close tickets. It prints a reminder for those.

## Anti-goals

- A confirmation that can be skipped by a flag, or a script that treats "yes" typed earlier as approval.
- A script that runs SQL, uses `--admin`, force-pushes or edits `.claude/skills/`.
- A report so long the worker reads it all anyway.

## Approaches

1. **Two Node scripts in `dnd-codex/scripts/`** (`verify.mjs`, `ship.mjs`) with pure check functions that tests can feed fake input. Matches `tickets.mjs`, `finish-headers.mjs` and the `node --test` tests already in `pi/` and `.claude/hooks/`. *Picked (my call).*
2. PowerShell scripts. Windows-only, hard to test, and the Mac is retired but CI may not be Windows.
3. Put the logic in a skill and let Claude run each command. Costs tokens every time and can drift. It is the problem we're solving.

## Design

### `npm run verify [-- --base origin/dev] [-- --fast]`

Runs in `dnd-codex/`. Compares `HEAD` to the base (default `origin/dev`). Each check prints one line: `PASS`, `FAIL` or `SKIP` with a reason.

| Check | How | Fails when |
| --- | --- | --- |
| Type check | `npm run typecheck` | exit code not 0 |
| Build | `npm run build` | exit code not 0 |
| Script tests | `node --test scripts/ ../.claude/hooks/` | any test fails |
| E2E | `npx playwright test` only the `e2e/*.spec.ts` files changed in the diff, or all if `src/` UI files changed and `--e2e` is passed; otherwise `SKIP` | a failure other than the known flake (`player-landscape.spec.ts:158`, rerun once alone) |
| Security scan | `npm audit --audit-level=high --omit=dev`, plus a scan of the diff for secret patterns (`.env*` files, `service_role`, `sk_live`, `-----BEGIN`, long JWT-like strings) | high advisory, or a secret pattern added |
| Rules | see below | any rule broken |

`--fast` skips build and e2e. Build and e2e run last so rule failures show quickly. If a check fails, the script still runs the others.

**Rules the script checks (on the diff against the base):**

1. No change to `src/data/changelog.ts` unless the branch is the release branch (`dev`/`main`) or `--allow-changelog` is passed.
2. No renamed `CodexDB`, `localStorage` key or demo database name: the set of string literals passed to `new Dexie(`, `localStorage.getItem/setItem/removeItem(` and the demo database names in `src/lib/demo.ts` must not lose any member present on the base. (Added keys are fine.)
3. Credits: if the diff adds or changes a file under `public/icons/`, `src/assets/`, a font file, or `package.json` dependencies, then both `src/pages/CreditsPage.tsx` and `../site/src/pages/credits.astro` must be in the diff. If it can't tell, it prints `WARN`, not `FAIL`.
4. Migrations: a new `supabase/migrations/*.sql` file needs a matching `supabase/tests/*.sql`, and the PR body must say "contains a migration". The report prints `MIGRATION: merge only after the owner says the SQL ran`. The script never reads or runs the SQL beyond scanning for `DROP`, `RENAME` and `NOT NULL` on existing columns (warn only).
5. No `.claude/skills/` edits from a `task/` branch, except `skill-proposals/`.
6. No `allowScripts` change in `package.json`.
7. Dexie store versions in the diff are consecutive and higher than the base's latest (warn if two are added or the number doesn't follow).
8. Branch name starts with `task/` and commit subjects follow Conventional Commits.

**Previews and files.** If `gh` finds an open PR for the branch, `verify` prints the per-deployment preview address from the `Cloudflare Pages` check (`<hash>.dndcodex.pages.dev`) or `preview not ready yet`. It also lists files the run produced (`dnd-codex/dist/`, `test-results/`, `playwright-report/` when they exist) as absolute paths. It writes the full output of each check to `dnd-codex/.verify/<check>.log` (git-ignored) and prints that path only on failure, so workers read the log only when they need it.

**Exit code:** 0 if every check passes or is skipped, 1 otherwise.

**Example report:**

```
verify  task/foo vs origin/dev  (3 files)
PASS  typecheck
PASS  build
PASS  script tests (14)
SKIP  e2e (no UI files changed)
PASS  security (audit clean, no secrets)
FAIL  rule: changelog.ts changed. Feature PRs don't add What's New entries.
PASS  rule: storage keys unchanged
PASS  rule: credits
Preview: https://a1b2c3d.dndcodex.pages.dev
Files:   E:\Code\DnDCodex\dnd-codex\dist
Result:  FAIL (1 of 8). Logs: E:\Code\DnDCodex\dnd-codex\.verify
```

### `npm run ship -- merge <pr>` and `npm run ship -- release`

Both are interactive. They refuse to run without a terminal (no piped input), so no other script or session can answer for the owner.

**`ship merge <pr>`**

1. Read the PR with `gh`: base must be `dev`, state `OPEN`, not a draft. Print title, ticket, head SHA, check status.
2. Refuse unless `Cloudflare Pages` passed. Never `--admin`.
3. If the PR changes `supabase/migrations/`, ask a second question: "Has the owner run the SQL? Type `sql ran`." Without that exact answer, stop.
4. Run `verify --fast` against the PR's head in the current checkout only if the checkout is that branch; otherwise print that it wasn't run. A `FAIL` stops the merge.
5. Print: "This will squash-merge PR #n into `dev` at commit `<full sha>` and delete the branch. Type `merge n` to continue." Anything else stops.
6. Run `gh pr merge <n> --squash --delete-branch --match-head-commit <full sha>`, confirm state `MERGED`, print the merge commit and the reminders: close the ticket, report to the owner.

**`ship release`**

1. `git fetch`. Stop if `main` has a commit `dev` lacks. Print `git log --oneline origin/main..origin/dev` as the list of what ships (counts, PR numbers).
2. Stop if the working tree isn't clean or `HEAD` isn't `origin/dev`.
3. Print the deeper-audit triggers from the `release` skill that it can detect (a migration since `main`, a new Dexie version, 12 or more PRs, more than 14 days since the last release) and say "run `RELEASE_AUDIT.md` first" if any apply. It doesn't run the audit.
4. Run the full `verify` (including e2e) on `origin/dev`. A `FAIL` stops the release.
5. Check `src/data/changelog.ts` on `dev` has an entry dated after the last release; if not, print `No What's New entry yet` and stop.
6. Print: "This will push `origin/dev` (`<short sha>`, N commits) to `main`, which deploys `app.squonkstable.com`. Type `release` to continue." Anything else stops.
7. Fast-forward push only: `git push origin <sha>:refs/heads/main` with `ALLOW_MAIN_PUSH=1` set for that one child process, not the shell. No `--force`. If Git rejects it, stop.
8. Print the reminders: `tickets release T-<n>`, update `docs/HUB-NOTES.md`, offer to archive finished sessions.

**Hard limits (tested):** the code never contains `--admin`, `--force` or `-f` as a push argument, never reads `supabase/` file contents to run them, and never sets `ALLOW_MAIN_PUSH` anywhere except the one push in `release`.

### Where the confirmation is enforced

The typed phrase must contain the PR number or the word `release`, so a stray Enter or "y" does nothing. The script reads from the real terminal. In a Claude session, the owner runs it in the terminal panel; Claude can't type the answer because the script rejects non-terminal input. This keeps the rule "merge only on the owner's yes" true even for a mistaken worker.

### Files

- `dnd-codex/scripts/verify.mjs`, `dnd-codex/scripts/ship.mjs`, shared helpers in `dnd-codex/scripts/lib/` (`rules.mjs`, `gh.mjs`).
- Tests next to them: `dnd-codex/scripts/verify.test.mjs`, `ship.test.mjs`, run with `node --test scripts/`.
- `package.json`: scripts `verify`, `ship`, `test:scripts`. `.gitignore`: `.verify/`.
- `skill-proposals/2026-12-08-verify-ship.md`: change `helper-change` step 4, `review-pr` steps 1 to 6 and `release` steps 2 to 5 to call the commands. Net lines negative. I don't edit `.claude/skills/`.

## Constraints

- One branch, `task/verify-ship`. One PR to `dev`. Conventional Commits.
- Scripts use only Node built-ins plus `git`, `gh` and `npm`. They must run on Windows with the Git Bash or PowerShell on PATH.
- The PR is merged only on your explicit yes in this session. This PR has no migration.

## Calls I made (change any)

- Node scripts, not PowerShell (see Approaches).
- E2E runs only when you pass `--e2e` or in `release`, because it is slow. `verify` skips it by default and says so.
- Rule 3 (credits) and rule 7 (Dexie versions) warn instead of fail when the script can't be sure.
- `ship` runs in your terminal panel and rejects non-terminal input. A worker can't merge on its own.
- Package audit is limited to production dependencies and `high` or worse.

## Left to the builder

- Exact secret patterns and the diff-parsing details for storage keys.
- How to get the preview address when the `Cloudflare Pages` check has no link (fall back to the PR comment).
- Wording of prompts and the report.
