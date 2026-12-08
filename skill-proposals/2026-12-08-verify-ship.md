# Proposal: use `verify` and `ship` in the skills

**Target files:** `.claude/skills/helper-change/SKILL.md` (step 4), `.claude/skills/review-pr/SKILL.md` (steps 1 to 2 and 6), `.claude/skills/release/SKILL.md` (steps 2 and 5), and the table in `helper-change/references/testing.md`.

**Change:**
- `helper-change` step 4: replace the typecheck, build and e2e instructions with "run `npm run verify` (add `--e2e` if UI flows changed) and read only its report".
- `review-pr` step 1: replace the manual rule checklist (scope, secrets, What's New, Dexie order) with "read the `verify` report". Step 6: replace the `gh pr merge` line with "the owner runs `npm.cmd run ship -- merge <n>` in the terminal panel".
- `release` steps 2 and 5: replace the checks and push with "the owner runs `npm.cmd run ship -- release`". Keep the audit list and the What's New rules.
- Say in the skills that PowerShell here blocks `npm` (script execution is off), so use `npm.cmd run ...` or `node scripts/verify.mjs`.

**Why:** Workers read less, and the merge and release rules are enforced by a typed confirmation instead of by following prose. `verify` also covers rules that are easy to miss (storage keys, Credits files, migration tests).

**Net lines:** about -25 (the manual checklists shrink to one line each).
