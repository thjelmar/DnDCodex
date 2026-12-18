---
name: helper-change
description: Use when making one change to Squonk's Table (D&D Codex) as a helper session or on the home PC — branching from dev, building and testing, opening the PR against dev, and merging after the checks pass. Not for releases (use release) or SQL (also load migration-handoff).
---

# Make one change (helper session or PC)

A change is one ticket or request that ships on its own. Follow-ups to the
same change stay in the same session and branch.

## Hard rules

- Never push to, merge into, or open a PR against `main`. Only the release
  session ships to `main`.
- A Worker never merges; the Hub does. The Hub may squash-merge into `dev`
  once it has checked the PR (the owner's standing yes, 2026-12-18).
- Never use `gh pr merge --admin`, never force-push, never merge someone
  else's PR.
- No What's New entry in the PR. The release session writes it (concurrent
  PRs all edit the top of `changelog.ts` and conflict).
- **Credits:** if the change adds or changes anything that needs a credit
  (icons, art, fonts, libraries, text, or data under an attribution license),
  update the app's Credits page and the site's
  `site/src/pages/credits.astro` in the same PR. If another open PR owns the
  site page, give that PR's session the exact entry. Record the source and
  license. Never add AI-generated art: the site says no generative AI is used.
- If the change needs SQL, load `migration-handoff` and follow it: you stop
  at the open PR.
- Two PRs that each add a Dexie store must use consecutive versions in merge
  order. Check `dev` for the latest version before picking yours.
- Demo mode (`isDemo()` in `src/lib/demo.ts`) must never touch Supabase.
- Never rename the `CodexDB` database (`src/db/db.ts`; names in
  `src/lib/demo.ts`) or any `localStorage` key. Renaming strands player data.

## Workflow

1. **Branch:** `git fetch`, then a branch `task/<short-slug>` from
   `origin/dev`, in your own worktree (Mac) or the permanent clone (PC).
   Check `git status` is clean first; if not, stop and report Blocked.
2. **Design first when it's big:** a new feature, a migration, or more than
   about 3 files gets a short design in `dnd-codex/docs/plans/` and the
   owner's approval before building. Smaller changes skip this.
3. **Build:** make the change with Conventional Commits (`feat:`, `fix:`,
   `refactor:`, `test:`, `chore:`). Run targeted tests per step; see
   `references/testing.md`.
4. **Check before the PR:** in `dnd-codex/`, `npm run typecheck` and
   `npm run build` must pass. Run `npm run e2e` once if the change touches
   UI flows.
5. **PR:** right before pushing, bring the branch up to date with
   `origin/dev`. Push, then `gh pr create --base dev` with a summary, the
   ticket number, and how to test it.
6. **Preview:** wait for the `Cloudflare Pages` check. Give the owner the
   per-deployment preview address (`<hash>.dndcodex.pages.dev`). See the
   `review-pr` skill for which address to use.
7. **Merge (Hub only), once the checks pass:**
   `gh pr merge <n> --squash --delete-branch --match-head-commit <full head SHA>`,
   then confirm `gh pr view <n> --json state` says `MERGED`.
8. **Report:** PR number, merge commit, ticket, what you verified and what you
   didn't. If you are the Hub, run `done T-<n>` (see `ticket-work`); a
   worker names the ticket and the Hub runs it. Say the session is ready to archive, and never
   archive or delete it without the owner's yes.
9. **Skill upkeep:** if a skill cost you work (wrong, missing, or made you
   read something useless), add one `skill-proposals/<date>-<topic>.md` to the
   PR: Target file, Change, Why, Net lines. No proposal is the normal outcome.
   Never edit `.claude/skills/` yourself.

## Facts you'll need

- App lives in `dnd-codex/`; run npm there. Node 24 (Mac: via nvm).
- `dev` deploys to `dev.dndcodex.pages.dev`; `main` is the live site
  `app.squonkstable.com`. Both share one Supabase database.
- The dev site and previews have no Supabase settings and no Google sign-in.
  Check signed-in features with `npm run e2e:live` or on the live site after
  release.
