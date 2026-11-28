# Release audit

A read-only check of `origin/dev` before a release to `main`. Run it when the
release session's trigger list says so (see the release section in the root
`CLAUDE.md`): a migration, a new Dexie store or sync channel, code that deletes
or moves user data, changes near the demo or Supabase boundary, about a dozen
PRs, or a gap of more than two weeks.

## How to run it

Start one worker session (a fresh worktree off `dev` is fine) and give it this
file as its brief, with the baseline filled in:

- Baseline: the SHA of `origin/main` (the last release).
- PRs since the baseline: `git log --oneline origin/main..origin/dev`.

The worker checks and reports only. It must not merge, push, release, archive,
delete, start other sessions, or change app code. Its one output is a report at
`dnd-codex/docs/audits/<date>-dev-audit.md`, left uncommitted.

## Scope rule

Signed-in features can't be checked on the dev site (Google sign-in works only
on the production domain). Don't sign in, and don't treat signed-in behavior as
a blocker. List those checks once, with no severity, in the "After release
(live site only)" section.

The demo must never touch Supabase: the dev site and the live site share one
database.

## Part 1: state of the world

1. Run `git fetch`. Report `git log --oneline origin/main..origin/dev`, and
   whether `main` has any commit `dev` lacks (flag it prominently).
2. Run `gh pr list --state open`. Name anything unexpected.
3. Check that the dev and live sites return HTTP 200, and that the latest deploy
   status of the `dev` head commit is success.
4. Run `npm --prefix dnd-codex run tickets -- list`. Summarize the Testing
   tickets that need `release T-<n>`, and anything that should be done but isn't.
5. In a temp worktree (detached `origin/dev`, not the main checkout), run
   `npm ci`, `npx tsc -b`, `npm --prefix dnd-codex run build`, and the full
   `npm --prefix dnd-codex run e2e` on your own `E2E_PORT`. Rerun each failure
   alone with `--workers=1`. Report any failure not on the known-flaky list in
   the open tickets (check `tickets list` for "Flaky"). Remove the temp
   worktree afterwards.

## Part 2: what changed

6. No-Supabase guarantee: `src/lib/supabase.ts` creates no client when
   `isDemo()`. `e2e/demo-isolation.spec.ts` and `e2e/demo-player-session.spec.ts`
   pass. Grep the changed code for `fetch(`, `supabase.`, `.rpc(` and Realtime
   use that isn't behind `isDemo()` or `isDemoCloud()`.
7. Demo-only UI leaking outside the demo (Demo controls, the banner, `isDemoCloud`
   branches): each must be gated.
8. Migrations and data safety: list new files in `supabase/migrations` and say
   which the owner must confirm are applied. Check Dexie store versions are
   consecutive with no duplicate. Check any deleting code (for example the
   blank-draft ledger in `src/lib/drafts.ts`) can't delete a record that has
   content or a reference, and that old records still load.
9. Check `dnd-codex/docs/DEMO.md` against the real UI, and list inaccuracies.
10. Scan `git diff --stat <baseline> origin/dev` for loose ends: leftover
    `console.log`, `debugger`, TODO and FIXME, commented-out code, unused
    exports or files, duplicate or dead CSS blocks at the end of
    `src/styles.css`, skipped or flaky-marked e2e specs, and stray built-in
    emoji icons (user-chosen emojis are fine).
11. Browser run with Playwright's WebKit and Chromium in a clean context on the
    dev site: enter the demo, exercise the features this release changed, and
    record console errors and failed requests. Confirm no request goes to a
    `supabase.co` host.

## Part 3: loose ends

12. List stale branches and worktrees for merged work, without deleting any.
13. List what still needs the owner on a real iPhone (not signed-in): touch
    gestures, the real keyboard, safe areas, landscape, the photo picker.
14. Check `dnd-codex/src/data/changelog.ts` and list the player-facing What's
    New entries the release session must add. Don't write them.
15. After release (live site only), once, no severity: the signed-in checks.

## Report

Write the report with a short summary first (PASS, PASS WITH NOTES, or ISSUES
FOUND), then findings grouped as Blocking, Should fix, and Nice to have, then
the loose-ends list, the "After release (live site only)" section, and a
recommended next step (release now, or fix X first). Tell the owner the
summary, the report path, and the recommendation in plain language.
