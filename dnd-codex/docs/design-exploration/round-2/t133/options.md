# T-133: movement range that routes around obstacles

**Status:** step 1 built (owner decisions 2026-12-04). The ring uses
`src/lib/rangePath.ts` for the DM and for a player's own-turn ring, on every
map with no toggle. Blockers come from `src/lib/rangeObstacles.ts`: `blocks`
props block, `difficult` props cost double, allies are pass-through only,
enemies block, and players' rings clip to fog-revealed cells. No corner
cutting. Steps 2 (wall tool) and 3 are not built.

![Plain ring compared with a path-aware ring](range-ring-mockup.svg)

## Recommendation

Build the path-aware ring in three steps, each shippable on its own:

1. **Blockers from tokens the DM already places.** Reuse the `blocks` marker on
   props (including the `w` by `h` footprint), and treat `difficult` props as
   double cost. No schema change and no new DM tool. This covers crates,
   statues, and wall segments built from long props.
2. **A wall tool.** Add a DM-drawn wall layer (cell edges, not cells) for
   buildings and dungeon walls, because props are a clumsy way to draw a long
   wall. Needs a new scene field and a migration.
3. **Auto-detection: don't build it.** It is unreliable and wrong in ways the
   DM can't see or fix.

Use a Dijkstra-style fill over cells (the bucket-queue version in the
prototype), draw the result as filled cells with a merged outline, and let the
DM choose per map whether players see the path-aware ring.

## Where obstacles come from

| Option | Effort | Accuracy | Verdict |
| --- | --- | --- | --- |
| Reuse the `blocks` and `difficult` markers on props | Small. The data exists and reaches players (migration 0047). | Good for crates, pillars, furniture. Poor for long walls. | **Do first.** |
| New wall marker (edges between cells) drawn by the DM | Medium. New tool, scene field, live payload, migration. | Exact. Also gives doors and windows later. | **Do second.** |
| New polygon marker | Medium to large. | Matches irregular terrain, but needs a rasterizing rule (a cell is blocked when more than half is covered). | Skip. Walls plus difficult props cover the need. |
| Auto-detect from the map image | Large. | Poor. Battle maps are art, so walls, shadows, and furniture look alike. Mistakes are silent. | **Don't build.** |
| Tokens as blockers | Small. | Rules differ: allies are passable, enemies block, size matters. | Optional add-on. The prototype supports `noStop` (pass through, can't stop) and `blocked`. |

Edge walls beat cell walls for step 2. A wall between two cells blocks movement
across it but leaves both cells usable. Cell blockers force the DM to give up a
whole square. The prototype treats blocked cells today. Supporting edges means
adding an "is this step across a wall edge" check in the neighbor loop. The
function stays pure and the cost stays the same.

## Algorithm

The prototype is a Dijkstra search whose priority queue is a bucket per cost.
Step costs are small integers (1 to 4) and the limit is the speed in squares,
so it settles every cell in order without a heap.

- **Diagonals.** Standard costs 1 per step. For 5-10-5, the search state is the
  cell plus the diagonal parity, because the cost of a diagonal depends on how
  many diagonals came before it on the same path.
- **Difficult terrain.** Entering a difficult cell doubles that step's cost.
- **No corner cutting.** A diagonal step is blocked when either neighboring
  orthogonal cell is blocked. A `cornerCutting` option turns this off.
- **Open ground.** Returns the same cells as today's `ringCells` for both
  diagonal rules and for Medium and Large tokens (tested).

A flood fill (breadth-first search) is simpler but can't handle difficult
terrain or 5-10-5, so Dijkstra is the right base.

## Large tokens

The search moves the footprint's top-left cell. A step is legal only when the
whole footprint fits on the board and clears every blocker, so a Large token
can't squeeze through a one-square gap (tested). The drawn ring is the union of
the footprints at every reachable origin, which matches today's ring in the
open. Footprint checks use 2D prefix sums, so each is constant time regardless
of size.

## What players see

- Player rings already show only on the player's own turn for their own token.
  The path-aware version needs the blocker and difficult cells in the live
  scene. Props with markers already arrive; a wall layer would be a new field.
- Decision for the owner: show players the true ring (they can infer wall
  positions from it) or only cells the DM has revealed. With fog of war on, the
  recommendation is to clip the ring to revealed cells so it never leaks hidden
  walls.
- Hidden or secret walls need a per-wall "players can't see this" flag in
  step 2. Until then, don't send unrevealed walls.

## Performance

The search touches at most the cells within the speed, about
`(2 * squares + 1)^2` states for open ground, doubled for the parity state. A
200 by 200 grid with a 12-square move runs in well under a millisecond-scale
budget; the test asserts under 250 ms. Prefix-sum setup is O(grid) per call, so
for very large boards, build the prefix sums once per scene and reuse them
across tokens.

## Drawing

| Style | Pros | Cons |
| --- | --- | --- |
| Filled cells (today's approach, one path of squares) | Easy, matches the current ring, readable around walls. | Edges look blocky. |
| Outline only | Cleaner. | Hard to read with holes (a pillar inside the ring) and with difficult terrain inside. |
| **Fill plus merged outline** | Best of both. | Needs an outline merge, a small cost. |

Recommendation: keep `BoardOverlays.tsx` drawing filled cells (it already
builds one `d` string from cells) and add a lighter outline later. Optionally
tint cells that cost the full budget, to show where the move ends.

## Open questions for the owner

1. Is "ring ignores walls" a bug to fix everywhere, or a per-map DM toggle?
2. Should allied tokens let you pass, and should enemies block? (The prototype
   supports both; the rules differ by table.)
3. Should the ring clip to fog-revealed cells for players?
4. Is cell-edge wall drawing worth a new DM tool, or are `blocks` props enough?
5. Should corner cutting be allowed? The prototype defaults to no.

## Prototype notes

- `reachableCells({ token, squares, rule, bounds, blocked, difficult, noStop,
  cornerCutting })` returns per-origin costs and the cells to draw.
- Tests cover open ground parity, a wall detour, a gap in a wall, corner
  cutting, difficult terrain, 5-10-5 cost, a dead end, Large tokens, pass
  through allies, and a 200 by 200 timing check.
- Run: `npx playwright test e2e/range-path.spec.ts --project=chromium`.
