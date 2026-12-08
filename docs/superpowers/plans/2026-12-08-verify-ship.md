# verify and ship Implementation Plan

> **For agentic workers:** Use superpowers:executing-plans. Steps use checkbox syntax.

**Goal:** Add `npm run verify` (short check report) and `npm run ship` (confirmed merge and release), with offline tests.

**Architecture:** Pure functions in `dnd-codex/scripts/lib/` take plain data (changed files, diff text, file contents) and return results. Thin entry scripts (`verify.mjs`, `ship.mjs`) gather the data with `git`, `gh` and `npm` and print. Tests feed the pure functions fake data.

**Tech stack:** Node built-ins only, `node:test`.

**Spec:** `docs/superpowers/specs/2026-12-08-verify-ship-design.md`

## Global constraints

- No new dependencies. Node built-ins plus `git`, `gh`, `npm`.
- `ship` never contains `--admin`, `--force` or `-f` for push; never runs SQL; sets `ALLOW_MAIN_PUSH=1` only for the one `main` push child process.
- `ship` refuses non-terminal input (`process.stdin.isTTY` false).
- Merge uses `--squash --delete-branch --match-head-commit <full sha>`.
- Don't edit `.claude/skills/`. Propose in `skill-proposals/`.

## Review focus

- A PR with a migration and no "sql ran" answer must not merge (test in Task 2).
- A confirmation like `y`, empty, or `merge 12` for PR 21 must not pass (Task 2).
- Renamed storage key (removed + added) must fail; only added key must pass (Task 1).
- Report stays under 25 lines even with many failures (Task 3).

## Task 1: Rule checks (`scripts/lib/rules.mjs`)

**Files:** Create `dnd-codex/scripts/lib/rules.mjs`, `dnd-codex/scripts/rules.test.mjs`.

**Produces:** `runRules(ctx) -> {name, status: 'PASS'|'FAIL'|'WARN', detail}[]` where
`ctx = { branch, commits: string[], files: {status:'A'|'M'|'D'|'R', path}[], base: (path)=>string|null, head: (path)=>string|null, patch: (path)=>string, prBody: string }`.
Paths are repo-root relative (`dnd-codex/...`). Rules in the spec: changelog, storage keys, credits, migrations, skills, allowScripts, dexie versions, branch and commits.

- [ ] Write failing tests: one passing and one failing case per rule (changelog touched fails; key removed fails, key added passes; icon added without credits files fails, with both passes; migration without test file fails; skill edit fails but `skill-proposals/` passes; `allowScripts` added fails; branch `feature/x` fails; commit `wip` fails).
- [ ] Run `node --test scripts/rules.test.mjs`; expect FAIL.
- [ ] Implement `runRules`. Storage keys: regex-extract string literals from `new Dexie(`, `localStorage.(get|set|remove)Item(`, and `const ... = '...'` names in `src/lib/demo.ts`; a key present in `base` but not `head` fails.
- [ ] Run tests; expect PASS. Commit `feat: add verify rule checks`.

## Task 2: Ship safety core (`scripts/lib/ship-core.mjs`)

**Files:** Create `dnd-codex/scripts/lib/ship-core.mjs`, `dnd-codex/scripts/ship.test.mjs`.

**Produces:**
- `checkMergeReady(pr) -> {ok, reasons[]}` (`pr = {baseRefName, state, isDraft, headRefOid, checks:{name,conclusion}[], files:string[]}`); needs base `dev`, `OPEN`, not draft, `Cloudflare Pages` success.
- `needsSqlConfirm(pr) -> boolean` (any file under `dnd-codex/supabase/migrations/`).
- `confirmMerge(input, n) -> boolean` (exact `merge <n>`); `confirmSql(input)` (exact `sql ran`); `confirmRelease(input)` (exact `release`). All trim, case-sensitive.
- `mergeArgs(n, sha) -> string[]` for `gh`; `pushArgs(sha) -> string[]` for `git`.
- `releaseGate({mainOnlyCommits, clean, headIsDev, changelogDate, lastReleaseDate}) -> {ok, reasons[]}`.
- `auditTriggers({migration, dexie, prCount, daysSinceRelease}) -> string[]`.

- [ ] Write failing tests for each, including: `merge 12` vs PR 21 false; `y` false; `mergeArgs` has `--squash`, `--match-head-commit`, sha, and no `--admin`; `pushArgs` has no `--force`/`-f`/`+`; a scan of `ship.mjs` and `ship-core.mjs` source for `--admin` outside comments and `--force`; main-only commit blocks release.
- [ ] Run; expect FAIL. Implement. Run; expect PASS. Commit `feat: add ship safety core`.

## Task 3: Report and verify (`scripts/lib/report.mjs`, `scripts/verify.mjs`)

**Files:** Create both, plus `scripts/verify.test.mjs`.

**Produces:** `formatReport({branch, base, fileCount, results, preview, files, logsDir}) -> string` (max 25 lines; failure detail trimmed to one line each); `parseArgs(argv) -> {base, fast, e2e, allowChangelog}`.

- [ ] Failing tests: all-pass report; one-fail report ends `Result:  FAIL (1 of N)`; 40 failures still at most 25 lines; `parseArgs` defaults and flags.
- [ ] Implement `report.mjs`. Implement `verify.mjs`: gather git data, run typecheck, build, `node --test` on scripts and `../.claude/hooks`, optional e2e, `npm audit --audit-level=high --omit=dev`, secret-pattern scan on added lines, `runRules`; write logs to `.verify/`; find preview via `gh pr view --json statusCheckRollup,comments`; exit 1 on any FAIL.
- [ ] Run tests, then `npm run verify -- --fast` on this branch. Commit `feat: add npm run verify`.

## Task 4: ship entry script

**Files:** Create `dnd-codex/scripts/ship.mjs`.

- [ ] Implement `merge <pr>` and `release` per the spec using `ship-core` (readline from TTY; exit with a message if not a TTY). Release pushes with `ALLOW_MAIN_PUSH=1` in the child `env` only.
- [ ] Manual checks: `npm run ship -- merge 999` (piped, expect TTY refusal); `npm run ship -- release` in the terminal answering `no` (expect it stops after printing the plan). Commit `feat: add npm run ship`.

## Task 5: Wiring and proposal

**Files:** Modify `dnd-codex/package.json` (scripts `verify`, `ship`, `test:scripts`), `.gitignore` (`.verify/`); create `skill-proposals/2026-12-08-verify-ship.md`.

- [ ] Add scripts. Write proposal (Target, Change, Why, Net lines). Run `npm run test:scripts`, typecheck, build. Commit `chore: wire verify and ship; propose skill updates`.
