---
name: release
description: Use when shipping Squonk's Table (D&D Codex) from dev to main — the weekly release, an early release the owner approved, or an urgent live patch straight to main. Covers checks, the deeper audit, What's New entries, and releasing tickets. Hub only, from the home PC.
---

# Release (`dev` to `main`)

Its only job is to ship what's on `dev` to `main` as one release. Cloudflare
Pages deploys `main` to `app.squonkstable.com` on every push.

## Hard rules

- Ask the owner before releasing. Never release past a failed check.
- The push to `main` must be a fast-forward. If Git rejects it, stop; never
  force.
- Only the Hub session on the home PC releases, and only after the owner says
  "release" in this session. The PC's `.git/hooks/pre-push` blocks pushes to
  `main` unless `ALLOW_MAIN_PUSH=1` is set. Set it for that one push only
  (`$env:ALLOW_MAIN_PUSH='1'; git push origin HEAD:main`), then clear it.

## When

Weekly on Friday around 2 PM, or earlier when the owner says a big change on
`dev` looks good ("ship it").

## Workflow

1. **What ships:** `git fetch`, then `git log --oneline origin/main..origin/dev`.
   If `main` has a commit that `dev` lacks, stop and tell the owner.
2. **Checks** on a detached checkout of `origin/dev` (a scratch worktree):
   `npm ci`, then in `dnd-codex/` the typecheck, `npm run build`, and
   `npm run e2e` (known flake: see `helper-change/references/testing.md`).
3. **Deeper audit, if any apply:** a Supabase migration, a new Dexie store
   version or sync channel, code that deletes or moves user data, a change
   near the demo or Supabase boundary (`isDemo()`, `src/lib/supabase.ts`),
   about a dozen or more PRs, or more than two weeks since the last release.
   Then run `dnd-codex/docs/RELEASE_AUDIT.md` in a read-only worker first.
   Say in the report which case applied.
4. **What's New:** one player-facing entry per visible change, in
   `dnd-codex/src/data/changelog.ts`. Format and rules:
   `references/whats-new.md`. Commit, then `git push origin HEAD:dev`.
5. **Release:** `git push origin HEAD:main`. As repo admin, GitHub prints
   "Bypassed rule violations" for the required check and accepts the
   fast-forward; that's expected.
6. **Tickets:** `npm --prefix dnd-codex run tickets -- release T-<n>` for each
   shipped ticket (`ticket-work`).
7. **Report:** what shipped (PRs, tickets), the checks and their results, the
   audit case, and anything the owner must check on the live site. Record
   the new `main` commit in `docs/HUB-NOTES.md`. List helper sessions that are
   now done, and offer to archive them.

## Urgent live patch (exception)

When the owner says to ship a fix now: branch from `origin/main`, open the PR
against `main`, squash-merge it on the owner's yes, add its What's New entry,
and run `release T-<n>`. Then merge `origin/main` into `dev` and push `dev`,
so `dev` stays ahead of `main`.
