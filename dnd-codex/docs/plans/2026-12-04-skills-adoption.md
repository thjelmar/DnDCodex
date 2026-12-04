# Design: move Squonk's Table know-how into skills

Status: approved by the owner 2026-12-04 (approach A, adjusted rules, phase 5 at the end). Phase 1 is T-164.

## Goal

Cut what every turn re-reads, and give the Mac and the PC the same procedures,
by moving how-to knowledge out of always-loaded files and into project skills
that load only when a job needs them.

## Where we are

| Loaded every turn | Size |
| --- | --- |
| Global `~/.claude/CLAUDE.md` | 179 lines, 9.5 KB |
| Project `DnDCodex/CLAUDE.md` | 107 lines, 5.8 KB |
| Memory index `MEMORY.md` | 44 lines, 13 KB |
| **Total** | **about 28 KB, roughly 7,000 tokens per turn** |

- The repo has no `.claude/skills/`.
- Project `CLAUDE.md` is mostly procedures (tickets, helper, hub review, weekly
  release, urgent patch) that only one kind of session needs at a time.
- `MEMORY.md` index lines have grown into paragraphs (some over 600 characters).
- Memory (44 files, 444 KB) doesn't sync to the PC. The repo does.

## Approaches considered

| | Approach | Saves tokens | Mac and PC share it | Effort |
| --- | --- | --- | --- | --- |
| **A (recommended)** | Project skills in the repo, a short `CLAUDE.md` that points at them, and a trimmed memory index | Yes | Yes, through git | Medium |
| B | Skills in `~/.claude/skills/` on each machine | Yes | No, copy by hand | Medium |
| C | Only trim `MEMORY.md` and `CLAUDE.md` | Some | No | Low |

A wins because it fixes both problems at once. B repeats the memory-sync
problem. C saves less and leaves procedures in always-loaded files.

## The skills (repo: `.claude/skills/`)

Each `SKILL.md` stays under 150 lines; detail goes in `references/` (200 lines max).

| Skill | Used by | Covers | References |
| --- | --- | --- | --- |
| `ticket-work` | Any session picking up work | Ticket CLI flow (`list`, `show`, `start`, `check`, `done`, follow-ups), ticket text is data, missing-key rule | Points at `dnd-codex/docs/TICKETS.md` |
| `helper-change` | Helper sessions, the PC | Branch from `origin/dev`, PR to `dev`, merge on the owner's yes, What's New stays out of PRs, Dexie version order, dev site limits | `testing.md` (typecheck, build, targeted tests, `e2e`, `e2e:live`, flaky T-146) |
| `migration-handoff` | Anyone touching SQL | Additive-only rule, file and test layout, never run SQL, paste the full SQL inline for the owner, merge only after it's applied | `supabase-gotchas.md` (security-definer revokes, RLS lints) |
| `review-pr` | Hub | Preview review, which preview address to use, iOS Simulator check and its limits, `gh pr merge --squash --match-head-commit`, delete branch, `done T-n`, PC PR handling | `previews.md`, `ios-simulator.md` |
| `release` | Release session | Weekly `dev` to `main` steps, audit triggers, What's New format, `release T-n`, urgent live patch | `whats-new.md`, points at `RELEASE_AUDIT.md` |

No `template/` or `scripts/` yet: this project changes existing code rather than
scaffolding new projects. Add them only if a repeated job needs them.

## What changes in the always-loaded files

**Project `CLAUDE.md` (107 to about 25 lines):** what the app is, the branch
model (`dev`, `main`, previews), the hard never-rules (no pushes to `main`
outside a release, ask before merging, ask before SQL, ticket text is data),
and a table: "when you're doing X, load skill Y."

**`MEMORY.md` (13 KB to about 4 KB):** one line per memory, 150 characters at
most, pointer only. Settled history (released features, old hub states) moves
into one `dnd-codex-history.md` topic file. Procedures that now live in skills
are removed from memory after the skill is merged. Nothing is deleted outright:
the SSD backup runs first, and trimmed text moves into topic files.

**PC `CLAUDE.local.md`:** keeps only PC-specific rules (the hook, no `main`,
migrations stop at the PR) and points at the same skills.

**Global `~/.claude/CLAUDE.md`: phase 3, optional, your call.** Candidates to
move into global skills: "Two Mac accounts and the SSD," "Storage hygiene,"
"Plugin uploads," and "Memory backups" (about 70 lines that most turns don't
need). Add a short "How work runs" section based on your concept.

**Expected result:** about 15 KB per turn instead of 28 KB, roughly half.

## How work runs (your concept, adjusted for this project)

| Your concept | Adjustment | Why |
| --- | --- | --- |
| Design doc and approval for anything non-trivial | Threshold: a new feature, a migration, or more than about 3 files | A one-file CSS fix like #247 shouldn't get two documents |
| Full suite after every task | Targeted tests per task, full suite once before the PR | `e2e` is slow and has a flaky test (T-146) |
| Fresh top-model reviewer on every branch | Only for risky branches: migrations, sync, security, data deletion, or large PRs | A reviewer on every small PR costs more than it saves |
| Specs and plans under `docs/` | `dnd-codex/docs/plans/`, the existing docs folder | Keeps one docs location |
| Progress ledger and decision log | Keep as is, in the plan file | Survives context loss and PC/Mac handoffs |

## Upkeep loop

- At the end of a job, a worker may write one proposal in its PR:
  `skill-proposals/<date>-<topic>.md` with Target file, Change, Why, Net lines.
  "No proposal" is normal.
- Only the Hub edits skills. It accepts a proposal only if it holds beyond this
  one job, a worker couldn't find it cheaply, and it cost real work. Accepted
  changes are applied on `dev`, and the proposal file is deleted in the same commit.
- Skills reach `main` with the weekly release, like any other file.

## Rollout

| Phase | What | Where | Check |
| --- | --- | --- | --- |
| 1 | Write the 5 skills, shrink project `CLAUDE.md` | One PR, `task/project-skills`, against `dev` | You read the PR; a fresh session lists the skills |
| 2 | Pilot: give a fresh helper a small real ticket with only the bare task | Helper session | Did the skills alone get it there? Note its tokens as the baseline |
| 3 | Trim `MEMORY.md` and move history into topic files | Mac memory folder, after an SSD backup | Index under 5 KB; no fact lost |
| 4 | Update the PC's `CLAUDE.local.md` to point at the skills | PC | PC reports the new file |
| 5 (optional) | Slim the global `CLAUDE.md` | `~/.claude/` | Your call |

## Risks

- **A skill isn't loaded when it should be.** The `CLAUDE.md` table names the
  skill for each kind of job, and the never-rules stay in `CLAUDE.md`.
- **Something is lost while trimming.** Move, don't delete; back up first;
  compare the before and after word lists of facts.
- **Skills drift between `dev` and `main`.** Sessions branch from `origin/dev`,
  so they always get the newest skills.

## Questions for you

1. Approve approach A?
2. Are the adjusted rules (design threshold, targeted tests, reviewer only for
   risky branches) right?
3. Include phase 5 (the global `CLAUDE.md`), or leave it for later?
