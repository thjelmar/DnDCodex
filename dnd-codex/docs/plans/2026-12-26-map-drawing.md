# Draw on the battle map (T-268)

## Intent

The Game Master (GM) marks up the battle map (arrows, zones, notes in line form) and
players see it live. No freehand drawing exists today.

## Decided by the owner (2026-12-26)

- Only the GM draws. Players only watch.
- Drawings stay until erased, saved per map and per floor.
- Fog covers drawings for players.
- Tools: freehand pen, line, arrow, rectangle, circle. Six colors, thin or thick.
  Erase, undo and clear all.

## Goals and non-goals

- Works with a mouse, a finger and a pen. Two fingers still zoom and pan.
- Not included: player drawing, fading "laser" marks, fills, text, moving or resizing a
  drawing, pixel erasing.

## Behavior

- A **Draw** tool sits with Fog and Measure. While it's on, one finger draws instead of
  panning. **Done** turns it off.
- Line and arrow: drag from start to end. Rectangle: corner to corner. Circle: from the
  middle outward. Shapes are outlines.
- Eraser: tap or drag across a drawing to remove the whole drawing.
- Undo removes the newest drawing. Clear all asks first and clears this floor only.
- Line width scales with the grid square, so it looks the same at any zoom.
- Players see a drawing when the GM lifts the finger, not while it's being drawn.
- A drawing that lies wholly on covered squares isn't sent to players at all.

## Approaches

1. **A `drawings` field on the map, plus one `drawings` column on the live scene
   (chosen).** Same path spell areas and doors use. Persists, late joiners see it, one
   small database change.
2. A database table with one row per drawing. Needed only if players draw. More SQL and
   permission rules for nothing today.
3. Send drawings over the ping channel. No SQL, but a player who joins or reloads sees
   nothing.

## How

- `Scene.drawings?: SceneDrawing[]` in grid cells, so a grid re-align carries them along.
  Old clients ignore it. No Dexie version bump (not indexed).
- `shared_scenes.drawings jsonb`, nullable, with a size check. Until the SQL runs, the
  app leaves the column off (the existing `writeLit` fallback), so nothing breaks.
- Freehand strokes are thinned before saving, and the live copy is capped, so the scene
  row stays small.
- Pure geometry (thinning, hit testing, fog filtering) in `src/lib/drawings.ts` with
  unit tests. Rendering in its own component; `Tabletop.tsx` only routes pointer events.
