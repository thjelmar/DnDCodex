# Proposal: drop the T-146 known flake and note the e2e port

**Target file:** `.claude/skills/helper-change/references/testing.md` ("Known flake" and "Setup gotchas").

**Change:**
- Delete the "Known flake" section. T-146 is fixed: the test no longer depends on the random initiative roll, and a failure there now blocks like any other.
- Add to "Setup gotchas": "Two worktrees can't run Playwright at once on the default port 5174. Set `E2E_PORT` (for example `E2E_PORT=5184`) in the second one."

**Why:** The flake note would let a real failure in `player-landscape.spec.ts` ship. The port clash cost this worker a failed run while the T-171 worker was testing in its own worktree.

**Net lines:** about -3.
