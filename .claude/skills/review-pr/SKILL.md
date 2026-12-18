---
name: review-pr
description: Use when the Hub reviews or merges a Squonk's Table (D&D Codex) pull request from a helper session or the home PC — reading the diff, checking the Cloudflare preview and the iOS Simulator, merging into dev after checking the PR (the owner's standing yes), and closing the ticket.
---

# Review and merge a PR (Hub)

## Hard rules

- Merging into `dev`: the owner gave a standing yes (2026-12-18). The Hub
  checks the PR first (checks, changed files, screenshots), then merges without
  asking. Ask if anything looks wrong.
- PRs merge into `dev`, never `main`. A PR against `main` is wrong unless the
  owner called it an urgent live patch (`release` skill).
- A PR with a migration merges only after the owner says the SQL ran
  (`migration-handoff`).
- Never `--admin`. If the ruleset shows BLOCKED, wait for the
  `Cloudflare Pages` check and retry.

## Workflow

1. **Read the PR:** `gh pr view <n>` and `gh pr diff <n>`. Check scope (only
   the task's files), no secrets, no `.env*`, no `allowScripts` change, no
   What's New entry, Dexie version order, and additive SQL.
2. **Wait for the check:** `gh pr checks <n>`. The `Cloudflare Pages` check
   gives the per-deployment preview address.
3. **Check the preview:** see `references/previews.md` for which address to
   use. Use the demo for player-side checks (Google sign-in works only on the
   production domain).
4. **Phone check:** for any UI or touch change, run the preview in the iOS
   Simulator, portrait and landscape where layout changes; see
   `references/ios-simulator.md`. Skip it for docs-only and pure-logic PRs,
   and say so.
5. **Report to the owner:** what you checked, what passed, and what you
   couldn't check (real keyboard, real pinch, signed-in flows, Home Screen
   mode, live push). Ask "Merge PR #<n> into `dev`?"
6. **Merge once it passes your checks:** get the full head SHA
   (`gh pr view <n> --json headRefOid -q .headRefOid`), then
   `gh pr merge <n> --squash --match-head-commit <full SHA>`. A short SHA is
   rejected. Confirm the state is `MERGED` and note the merge commit.
7. **Clean up:** delete the remote branch if `gh` didn't
   (`git push origin --delete <branch>`), run `done T-<n> "<note>"`
   (`ticket-work`), and update the project memory if a durable fact changed.
8. **Skill proposals:** if the PR has `skill-proposals/*.md`, accept one only
   if it holds beyond this job, a worker couldn't find it cheaply, and it cost
   real work. Apply accepted changes on `dev`, delete the proposal file in the
   same commit, and prefer changes with net lines of 0 or less.

## PRs from the home PC

The PC pushes `task/<slug>` branches and opens or merges PRs into `dev` itself
(normal changes, once the Hub has checked them). It never pushes to `main` (a
pre-push hook blocks it) and stops at the PR for migrations. The Hub closes
the ticket and ships the change in the next release.
