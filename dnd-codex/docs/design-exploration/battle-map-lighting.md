# Battle map walls, lighting and vision (T-245)

Status: **design only**. Nothing is built, committed to the app, or applied to the database. No SQL file is attached.
Date: December 17, 2026. Base: `origin/dev` at `2c1d57f`.

## Summary

The owner draws maps in Dungeondraft and wants the battle map to work more like Foundry VTT: walls that block sight, doors that open, torches that light a room, and a little motion.

The recommendation, in one paragraph: ship it in four steps, each useful alone. **Step 1** imports a Dungeondraft Universal VTT file (`.dd2vtt`) and keeps its walls, doors and lights on the scene. The DM sees them drawn on the map. Players see no change. **Step 2** turns walls into automatic fog: the DM's device works out what the player tokens can see and adds it to the fog the app already has. **Step 3** adds real lighting and vision (darkness, torches, darkvision) on a canvas layer. **Step 4** adds motion: tokens glide, doors swing, flames flicker.

Only step 3 needs SQL. It is one additive migration. Steps 1, 2 and 4 need none.

## Goals, non-goals, anti-goals

### Goals

- A DM who builds a map in Dungeondraft exports one file, imports it, and gets a playable map: the picture, the grid, walls, doors and lights, with no hand tracing.
- Players only see what their characters could see, and the DM does not have to paint fog by hand.
- The DM stays in control. Every automatic result has an override.
- It works on an iPhone and on the DM's laptop.

### Non-goals

- Copying Foundry feature for feature. We skip its module system, weather, tile layers, darkness-sensitive effects and animated map backgrounds.
- A full wall editor. Step 1 only imports. A small "draw a wall" tool is an open question below.
- Blocking token movement with walls. Today the range ring walks around props that block (`src/lib/rangePath.ts`). Walls could feed it later, but that is not part of these four steps.
- Reading other VTT formats (Foundry, Roll20). `.dd2vtt` only.
- Dynamic light that moves with a token in real time on every device. See "Performance".

### Anti-goals (this fails even if it works)

- A player's device receives a hidden token, a DM note, or the layout of rooms the party hasn't found.
- The demo, or a signed-out user, writes to Supabase.
- A map with walls is slower to run than a map without them on an iPhone.
- An old copy of the app (a stale tab on `main`) breaks when it meets a scene that has walls.

## What the code does today

| Question | Finding |
| --- | --- |
| What is a battle map? | `Scene` in `src/db/types.ts`: map image id, `width`, `height`, `grid` (`cellPx`, `offsetX`, `offsetY`, `show`, `color`, `opacity`, `light`), `tokens`, `fog`, `templates`, `groups`, `source`. All fields after `grid` are optional, so old scenes still load. |
| How is fog stored? | `SceneFog`: `enabled` and `revealed`, a list of `"col,row"` cell keys. Every other cell is covered. The DM paints it by hand with a brush (`fogTool` in `Tabletop.tsx`). It is one fog for the whole party. |
| How is fog drawn? | An SVG `<mask>` in `Tabletop.tsx`. The DM sees the covered cells dimmed (50%). Players see them solid (`tabletop-fog-opaque`). |
| Is there light already? | `SceneGrid.light` is one of `bright`, `dim`, `dark`. It tints the whole map. Players see the full tint, and the DM sees half strength. There are no light sources. |
| What is a door today? | A **token** with `kind: 'door'` and `doorSceneId`. It links to *another map*, for example a tavern on a town map (T-217 to T-244). It does not block sight. |
| How do players get the map? | The DM's device pushes a debounced copy (250 ms) to Supabase. `src/pages/useDmLiveScene.ts` writes the `shared_scenes` row and a diff of `shared_scene_tokens`. Players read both with Realtime (`src/auth/liveScene.ts`). |
| What do players receive? | Only fields `sceneToRow` and `tokenToRow` name. Tokens are built field by field (`toLiveTokens`), so DM-only fields (`kind`, `doorSceneId`, `groupId`, notes) never travel. `playerVisibleTokens` drops hidden tokens and tokens on covered cells. The DM's device filters; players never receive what they must not see. |
| Where does the map picture live? | On the DM's device as a data URL in Dexie (`StoredImage`). For live play it is also uploaded, best effort, to the private `battlemaps` bucket (`src/lib/mapStorage.ts`, path `<campaignId>/<imageId>.webp`). Players download it through the bucket's member-read policy. |
| How big can a map be? | `MAP_MAX_DIM` is 6144 pixels per side (`src/lib/tabletop.ts`). `processImageFile(file, MAP_MAX_DIM)` converts to WebP. The library and "my maps" already use it. |
| Rendering | Tokens, grid, fog and templates are SVG inside `Tabletop.tsx`. There is no `<canvas>`. Tokens jump to their new cell; nothing eases. |
| Reduced motion | `useReducedMotion` (`src/lib/useReducedMotion.ts`) and CSS `prefers-reduced-motion` rules exist. |
| Character data | The D&D Beyond import fills a free-text `senses` string such as "Darkvision 60 ft." (`src/lib/ddb.ts`). Stat blocks also have `senses`. There is no number field. |

## 1. Import: Dungeondraft Universal VTT (`.dd2vtt`)

### What the file is

A `.dd2vtt` file is JSON text. Dungeondraft writes it from **File → Export → Universal VTT**. As I understand the format (see "What I could not verify"):

| Key | What it holds |
| --- | --- |
| `format` | A version number. |
| `resolution` | `map_origin`, `map_size` (both in grid squares) and `pixels_per_grid`. |
| `line_of_sight` | A list of polylines. Each polyline is a list of points that make a wall. Points are in grid squares, not pixels. |
| `objects_line_of_sight` | Like `line_of_sight`, for objects that block sight. |
| `portals` | Doors and windows. Each has a `position`, two `bounds` points, a `rotation`, `closed` and `freestanding`. |
| `lights` | Each has a `position`, `range` (in squares), `intensity`, `color` and `shadows`. |
| `environment` | `baked_lighting` and `ambient_light` (a color). |
| `image` | The map picture as base64 text (PNG or WebP). |

### What we keep, map, and ignore

| Keep and map | How |
| --- | --- |
| `image` | Decode to a file, run it through `processImageFile(file, MAP_MAX_DIM)`, and store it like any other map image (see "Large files"). |
| `resolution.pixels_per_grid` | Becomes `grid.cellPx` after the image is scaled. `offsetX` and `offsetY` are 0, because Dungeondraft's grid starts at the map's corner. |
| `map_size` | Gives columns and rows. We still store `width` and `height` in pixels as today. |
| `line_of_sight` and `objects_line_of_sight` | Wall segments, converted to fractional cells (see section 3). |
| `portals` | Doors on a wall (see section 3). |
| `lights` | Light sources (see section 3). |
| `environment.ambient_light` | Tint hint. We use it only to suggest a darkness level on import. |

| Ignore | Why |
| --- | --- |
| `baked_lighting` | Means the exported picture already has light painted in. We keep the picture and show a note: "This map has lighting baked in, so our lights will stack on top of it." |
| `intensity` beyond a light's brightness | Foundry-style exact falloff curves don't map to D&D bright and dim light. |
| `shadows` per light | We treat every light as casting shadows from walls. |
| Unknown keys | Ignored, so a newer Dungeondraft version doesn't break the import. |

Pick: **store walls in grid cells, not pixels.** Tokens, templates and fog already use cells, so walls ride along when the DM re-aligns the grid. It also means the image can be downscaled without touching any wall.

### Large files and image limits

- A `.dd2vtt` file is about a third bigger than its picture, because base64 adds a third. A big Dungeondraft map (for example 50 by 40 squares at 256 pixels) can be 20 to 60 MB.
- **Limit: 80 MB per file.** Above that, refuse with a plain message: "This file is too big. In Dungeondraft, export at a lower pixels-per-square, then try again." The limit is my pick; the owner's real maps decide it (open question 9).
- **Don't build a data URL for the whole file.** Read the file as text, parse the JSON, then turn the `image` string into a `Blob` with `atob` in chunks, and hand it to `processImageFile`. This avoids holding three copies of a 60 MB string at once.
- **Image size:** `processImageFile(file, MAP_MAX_DIM)` already caps each side at 6144 pixels and writes WebP. If the image is scaled by a factor `s`, `cellPx = pixels_per_grid × s`. Walls don't change because they are in cells.
- **Phone import:** an iPhone can run out of memory on a 60 MB file. Pick: the import button works everywhere, but on a small screen it warns for files over 25 MB and suggests importing on a laptop. The DM's maps are then on the phone through the normal scene sync.
- **Progress:** show "Reading file", "Converting image", "Saving" so a slow import doesn't look frozen.

### Where the picture is stored

The same as every battle map today. No new storage:

1. `createImage` saves the WebP data URL in Dexie, which stays on the DM's device. The demo blocks it already (`blockDemoWrite`).
2. The existing helper in `BattleMapPage.uploadMap` uploads the file best effort to the private `battlemaps` bucket and sets `storagePath`, so players get it for live play.
3. The `.dd2vtt` file itself is **not** kept. Only what we use is stored. This keeps the base64 copy out of the database.

### Import flow, as the DM sees it

1. In **Battle map**, choose **Import Dungeondraft map**.
2. Pick the `.dd2vtt` file.
3. A summary appears: "Map 40 × 30 squares. 212 wall pieces, 9 doors, 14 lights." with two checkboxes, both on: **Import walls and doors**, **Import lights**.
4. **Import** creates a new scene. Tokens and fog start empty. Re-importing into an existing scene is open question 8.

## 2. Data model

### New optional fields on `Scene`

All new fields are optional, so a scene without them is exactly what we have now.

```ts
interface Scene {
  // ...existing fields...
  /** Wall pieces that stop sight (and later movement). Cells, not pixels. */
  walls?: SceneWall[]
  /** Doors set into walls. They open and close. */
  wallDoors?: SceneWallDoor[]
  /** Light sources placed on the map. */
  lights?: SceneLightSource[]
}

interface SceneWall {
  id: Id
  /** Two end points, in fractional cells. */
  a: [number, number]
  b: [number, number]
  /** 'wall' blocks sight. 'window' lets light and sight through but stops a body (later). */
  kind?: 'wall' | 'window'
}

interface SceneWallDoor {
  id: Id
  /** The two ends of the door, in fractional cells. */
  a: [number, number]
  b: [number, number]
  open: boolean
  /** The DM locked it. A locked door can't be opened by the DM's quick click. */
  locked?: boolean
  /** Hidden from players until found. A hidden door counts as a plain wall to players. */
  secret?: boolean
}

interface SceneLightSource {
  id: Id
  col: number          // fractional cells
  row: number
  brightFt: number     // full light
  dimFt: number        // dim light, measured from the same center
  color?: string       // default warm white
  flicker?: boolean
  /** Hidden lights don't light the map for players until the DM turns them on. */
  on?: boolean
}
```

Walls from Dungeondraft arrive as long polylines. We split each into two-point segments when we store them, so every later step handles one simple shape.

A token can also carry light and sight (step 3):

```ts
interface SceneToken {
  // ...existing fields...
  /** A torch or lantern this token carries. */
  light?: { brightFt: number; dimFt: number; color?: string; flicker?: boolean }
  /** How far this token sees in the dark. Unset on a character = from its sheet. */
  darkvisionFt?: number | null
}
```

`SceneGrid.light` stays as it is. In step 3 it becomes the darkness level (`bright` is 0, `dim` is 0.5, `dark` is 1), and an optional `darkness` number from 0 to 1 allows in-between values. It lives inside the `grid` JSON that is already shared, so it needs no SQL.

### How wall doors relate to door tokens

They are two different things. I keep them separate on purpose.

| | Door token (today) | Wall door (new) |
| --- | --- | --- |
| What it is for | Travel to another map. | Stop or allow sight on this map. |
| Stored as | A `SceneToken`, `kind: 'door'`. | `Scene.wallDoors`, not a token. |
| Moves by drag | Yes. | No. It is part of a wall. |
| Players see it | When the DM shows it. | As a door symbol (step 3) or just the open or closed gap. |

Why not make portals into door tokens? Tokens are one cell and live in the token list that syncs with every move. Portals are thin lines on a wall, there are many of them, and sight depends on their state. Treating them as tokens would put a lot of geometry into the token sync.

A **link** between the two is possible later. A wall door could carry an optional `doorTokenId`, so opening the front door of the tavern also offers to open the tavern map. I leave it out of the four steps (open question 10).

### What is stored where

| Data | On the DM's device (Dexie) | Syncs to the cloud with the scene | Reaches players |
| --- | --- | --- | --- |
| The map picture | Yes. | Existing `battlemaps` upload. | Yes, as today. |
| `walls`, `wallDoors`, `lights` (full set) | Yes, inside the `Scene` record. This is a new optional field in an existing JSON record, so there is no new Dexie store and no Dexie version change. | Yes, through the existing scene records sync (the data is just more JSON in the same record). | **Step 1 and 2: no.** Step 3: a filtered copy (see below). |
| Fog (`revealed`) | Yes. | Yes. | Yes, as today. |
| Token `light`, `darkvisionFt` | Yes. | With the scene. | Step 3: only the fields the lighting needs, never the notes or links. |
| Door state (`open`) | Yes. | With the scene. | Step 3: with the filtered wall copy. |

### Do players get wall geometry?

**Steps 1 and 2: no.** The DM's device does the sight math and sends only the result, which is the same fog list as today (`revealed` cells) plus the tokens that are on visible cells. Nothing new reaches a player's device, so there is nothing new to leak.

**Step 3: yes, but only the walls the party already knows.** A player's phone needs walls to draw its own view smoothly. Sending the whole map's walls would let a player read the shape of rooms they haven't entered, for example by opening the app's network traffic. My pick:

- The DM's device sends a wall piece only if one of its ends touches a cell in the explored (revealed) area.
- A **secret** door is sent as an ordinary wall until the DM reveals it.
- The player's copy has no ids that link to DM notes, no names, and no tokens.
- Light sources are sent only when they are on and either in or next to the explored area.

This still shows a player a wall they have seen. It does not show a room they haven't. A player who tries hard could see where explored walls end, but that is what the character would see too.

The other option is to send no walls and have the DM's device send a finished picture of what each player sees. It is safest, but it costs many messages while a token moves and breaks smooth light on a phone. I don't recommend it. See open question 3.

**Hidden tokens stay hidden.** The DM's device keeps filtering tokens before they are sent, as `playerVisibleTokens` does now. In step 2 that filter also checks the current line of sight, so a monster in an explored room that no player can see right now is not sent at all.

### What needs SQL

The `migration-handoff` skill requires additive changes only. Here is the full list.

| Step | SQL needed? | Why |
| --- | --- | --- |
| 1. Import | **No.** | The new `Scene` fields are optional JSON inside records that already sync (the account records channel). No Dexie store changes, so no Dexie version bump. The picture uses the existing bucket. Nothing is sent to players. |
| 2. Automatic fog | **No.** | The result is the existing `shared_scenes.fog` JSON column. The `auto` flag lives inside that JSON. Old clients read `revealed` and ignore the rest. |
| 3. Lighting and vision | **Yes: one migration.** | Players need the filtered walls, doors and lights, and tokens need to carry light. Proposed, all nullable and additive: `shared_scenes.walls jsonb`, `shared_scenes.wall_doors jsonb`, `shared_scenes.lights jsonb`, `shared_scene_tokens.light jsonb`, `shared_scene_tokens.darkvision_ft integer`. Each `add column if not exists`. No drops, no renames, no NOT NULL. A test file in `supabase/tests/` ends in `ROLLBACK`. The row-level policies on both tables already cover new columns. |
| 4. Animation | **No.** | Rendering only. |

Rules that apply to the step 3 migration:

- The owner runs the SQL. Nobody else does. The PR merges only after the owner says it ran. The code that writes the new columns must not ship to `main` before the migration is applied (the same rule as migration `0056`).
- An old copy of the app that doesn't know the columns reads and writes the same rows as before. It ignores the new data. It will draw the scene with fog and tokens only.
- `docs/RELEASE_AUDIT.md` lists "a migration" and "a new sync channel" as triggers for the deeper audit before a release. Step 3 hits the first trigger. Ask for the audit.
- Check whether a Realtime row-size limit matters for `shared_scenes` once walls are added. I did not verify it. Filtering the walls (above) keeps the row small.

## 3. Automatic fog (step 2)

### How it works

1. The DM turns on **Automatic fog** on a scene that has walls.
2. For every player token (a token a player controls, or a token with kind Character that the DM marks as seeing), the DM's device works out the area that token can see. This is a **visibility polygon**: stand at the token's center, cast rays to every wall end point, and keep the nearest hit. It is a standard, cheap algorithm.
3. A cell counts as seen if the center of the cell is inside any player's polygon.
4. Seen cells are **added** to `fog.revealed`. They are never removed by walking away. That is the explored-area memory, and it needs no new storage because `revealed` already is that list.
5. The DM's device pushes the new fog with the usual debounced update.

The party shares one fog, as it does today. Per-player fog is a non-goal.

### Doors

- A **closed** wall door is a wall. An **open** one is a gap.
- The DM clicks a door on the map to open or close it. A locked door asks for a second click.
- Opening a door recomputes sight at once, so the room beyond appears.
- A **secret** door counts as a wall for the polygon, whatever its `open` state, until the DM unmarks it.

### Living with manual fog

Both work on the same `revealed` list, so there is one source of truth.

| DM action | Result |
| --- | --- |
| Paint **Reveal** with the brush | Adds cells, as today. |
| Paint **Hide** with the brush | Removes cells. If a player token can still see them, they come back on the next move. To keep an area hidden, use **Pause automatic fog**. |
| **Pause automatic fog** | Stops adding cells. Manual painting works as it does today. |
| **Reveal all** and **Reset explored area** | Fill the list, or empty it. |
| **Automatic fog off** | The scene goes back to manual fog. Nothing is lost. |
| A scene with no walls | The toggle is off and says why. Manual fog is unchanged. |

`SceneFog` gets one optional flag, `auto?: boolean`, plus an optional `paused?: boolean`. An old client sees an ordinary fog list.

### Where it runs and when

- It runs on the **DM's device only**. It needs full walls, and the DM's device is the only one that has them in steps 1 and 2. It also means the same result for every player and no way to cheat by editing a local copy.
- It recomputes when a player token **finishes** moving, when a door changes, when a wall changes, and about 10 times a second while the DM drags a player token. It never runs on a timer.
- It runs once per token that moved, not once per token. Only moved tokens are recomputed. The shared result is a union.
- The cell test touches only the cells inside the polygon's bounding box. A 40 by 30 map with 10 player tokens should take a few milliseconds.
- **Risk:** the fog list grows. A 100 by 100 map fully explored is 10,000 keys of about 8 characters, about 80 KB. We push it as one JSON value. If real maps get much bigger, add a compact form (row runs) as a *new* optional field, and keep `revealed` for old clients. Don't change `revealed` itself.

### Override summary

The DM can always: pause it, paint over it, reveal all, reset, open or lock any door, mark a door secret, or turn it off. Nothing automatic is permanent.

## 4. Lighting and vision (step 3)

### Rules in plain words

This follows the D&D 5th edition rules, not Foundry's exact numbers.

- A **light source** has **bright** light out to one distance and **dim** light out to a second distance. A torch is 20 ft bright and 40 ft dim. A lantern is 30 and 60. A Light cantrip is 20 and 40.
- The map has a **darkness level**. In a dark scene, only lit areas are visible without darkvision.
- A token **sees** a cell if (1) there is a clear line from the token to the cell, and (2) the cell is lit (by a source, or by the ambient level), or the cell is within the token's **darkvision** range.
- **Darkvision** treats dim light as bright and darkness as dim, out to its range.
- Everything stays in feet and converts through the grid's `cellPx`, so it matches the range rings.

### Where the numbers come from

| Input | Source |
| --- | --- |
| Lights from the file | Dungeondraft `lights`. Range in squares times 5 ft is the dim distance. Bright is half of it. The DM can edit both. |
| Lights placed by hand | A **Light** tool in the board toolbar. Click the map, choose a preset (Torch, Lantern, Light cantrip, Campfire, or custom). |
| A light a token carries | The token's `light`. The light moves with the token. |
| Vision range | One default for everyone (normal sight in lit areas is unlimited). |
| Darkvision | Parsed from the character's `senses` text (for example "Darkvision 60 ft." gives 60). The DM can override it per token with `darkvisionFt`. If nothing is found, 0. |
| Darkness | `grid.light`, mapped to a number, plus an optional slider. A map imported with `ambient_light` suggests a level. |

### What each person sees

- **Players** see: lit areas in color, dim areas shaded, darkness as black, and **explored but not currently seen** areas as a gray memory (the existing fog logic gives the memory).
- **The DM** sees everything, with the lighting shown at about half strength, the way fog and tint already work for the DM (`Players see the full tint. You see it at half strength.`). A toggle shows exactly what players see.
- Monsters on a cell nobody can currently see are not sent to players.

### Torches and flicker

A light with `flicker: true` varies its radius by a few percent and its brightness a little, on a slow irregular cycle. Flicker is drawing only. It never changes who can see what, so it needs no recompute and no data messages. With reduced motion on, flicker is off (see step 4).

## 5. Animation (step 4)

| What | Plan |
| --- | --- |
| **Token movement** | A token glides from its old cell to the new one over 180 to 250 ms with an ease-out curve. A long drag still follows the pointer: easing applies only on a drop, a teleport (door travel), or an update from another device. The DM's drag stays instant so it feels direct. Today tokens jump. |
| **Door open and close** | A door symbol rotates or slides over about 250 ms. Sight updates at the end of the motion, or at the start when reduced motion is on. |
| **Light flicker** | See above. It runs at 12 to 15 frames a second, not 60. |
| **Fog and light changes** | New cells fade in over 300 ms instead of appearing. |

**Reduced motion.** Use the existing `useReducedMotion`. When on, tokens move instantly, doors change state with no swing, lights hold steady and fog changes don't fade. The map is just as usable, only still. There is also a DM setting to turn effects off for everyone at the table (open question 6).

The existing back arrow on the detail map was tuned to 0.225 s (T-244). I use that as the feel for the other short motions.

## 6. Performance and devices

### Rendering

- **Step 1** draws walls, doors and lights as an SVG overlay for the DM only. Even a big map has a few hundred line pieces, which SVG handles easily.
- **Step 2** keeps SVG. The fog is still cells, so the existing mask works. No canvas needed.
- **Step 3** adds one `<canvas>` layer above the map, below tokens, for light. SVG masks with radial gradients per light get slow on phones. The canvas does this:
  1. Fill with the darkness color.
  2. For each light, build its visibility polygon, clip to it, and paint a radial gradient with "erase" mode so the light cuts through the dark.
  3. Combine with each player's own vision (darkvision) the same way.
- **Canvas size follows the screen, not the map.** An iPhone limits one canvas to about 16 million pixels, and a 6144 by 6144 map is 37 million. The canvas covers only what's on screen, at device pixel ratio capped at 2 (1 on phones with a large map) and is redrawn when the player pans or zooms.
- **Step 4** uses CSS transitions for tokens and doors where they work, and one animation frame loop that runs **only while something is flickering or moving**. When nothing moves, no loop runs and the battery is saved.

### Where the math runs

| Math | Device | Why |
| --- | --- | --- |
| Fog from sight (step 2) | The DM's device. | Needs all walls. One authority. Decides which tokens players may receive. |
| Which tokens players receive | The DM's device. | It already filters (`playerVisibleTokens`). Hidden data never leaves. |
| Drawing light and the player's own view (step 3) | Each player's device, from the filtered walls and lights. | Smooth drawing with no network round trip. |
| Flicker | Each device, draw only. | No data. |

A player drags their own token locally and sees their light follow at once. The DM's device then recomputes fog and token visibility from the move that comes back.

### How often it recomputes

- Sight polygons: on token end of move, door change, wall change, light change. While dragging: at most 10 a second, and only for the token being dragged.
- Light canvas: on those same changes, on pan and zoom, and while a flicker runs (12 to 15 frames a second for lights on screen only).
- **Caps for phones:** at most 24 lights counted at once (the nearest to the screen center win), and walls cut to those within 2 screens of the view before the polygon runs. Dungeondraft maps can have hundreds of lights, so this cap matters.

### iPhone cost

I can't measure it from here, and there is no iOS Simulator on this PC. The plan:

- Build the sight math as a pure function with unit tests and a timing test on 1,000 walls and 30 lights.
- Add a quality switch (Auto, Low) in the DM settings. Low drops flicker, halves canvas resolution, and caps lights at 12. Auto picks Low on small, slow devices.
- The owner tests step 3 on their iPhone from the Cloudflare preview before it merges.

## 7. Staging

Each step ships alone and the next doesn't depend on a later one. Sizes: small, medium, large.

### Step 1: Import with walls, doors and lights stored and drawn

- **The owner sees:** an **Import Dungeondraft map** button. A new scene with the picture and grid in the right place. A toggle **Show walls, doors and lights** that draws them over the map for the DM. Clicking a door opens or closes it (drawn differently). Players see no change.
- **Size:** medium.
- **Tickets (suggested):**
  1. Parse and check a `.dd2vtt` file (pure code, with tests and sample files).
  2. Import screen, progress, limits and the new scene.
  3. Store `walls`, `wallDoors` and `lights` on the scene (types and tests).
  4. Draw them for the DM, plus the door click.
- **Risks:** huge files and memory on phones. My format notes are unchecked until a real file is tried. A wrong scale would put every wall in the wrong place, so the first ticket checks scale against a real export.
- **SQL:** none.

### Step 2: Automatic fog

- **The owner sees:** a toggle **Automatic fog**. As a player token moves, the room appears. Closed doors hide what's behind them. Opening a door shows the next room. The fog toolbar still works and gains **Pause automatic fog**, **Reveal all** and **Reset explored area**.
- **Size:** medium.
- **Tickets:**
  1. Sight math: a visibility polygon from walls and doors (pure code, many tests).
  2. Turn the polygon into revealed cells and add them to fog, with the pause and override controls.
  3. Filter tokens by current line of sight before sending.
  4. Wire it to the DM's move, door and wall events at the right rate.
- **Risks:** a wrong edge case in the math (a token standing on a wall line, a door at a corner), and a fog list that grows on very large maps. Both are testable.
- **SQL:** none.

### Step 3: Lighting and vision

- **The owner sees:** a darkness setting, a **Light** tool and presets (Torch, Lantern, Campfire), lights from the import, tokens that carry a torch, darkvision read from the character sheet, and a player view with real darkness, soft lit circles, and gray memory of explored rooms. A DM toggle shows what players see.
- **Size:** large.
- **Tickets:**
  1. The migration and test file (**the owner runs the SQL**), plus the filtered wall and light copy sent to players.
  2. The canvas lighting layer and the DM's view.
  3. The Light tool, presets and the token light field.
  4. Darkvision from sheets, per-token override, and the quality switch.
  5. Player rendering and iPhone checks.
- **Risks:** phone speed (largest risk), leaking wall layout (the filter must be tested), and an old tab on `main` meeting a scene with the new columns (it must ignore them).
- **SQL:** **yes**, one additive migration (section 2).

### Step 4: Animation

- **The owner sees:** tokens glide, doors swing, torches flicker, fog and light fade in. Reduced motion turns it all off.
- **Size:** small to medium.
- **Tickets:**
  1. Token easing and reduced motion.
  2. Door animation.
  3. Flicker (needs step 3) and fade-ins.
- **Risks:** feel, not correctness. Easing on a synced update can look wrong if two updates arrive close together, so the rule is to ease only from the token's last drawn position.
- **SQL:** none.

Token easing and the door swing can ship before step 3. Only flicker needs it. If the owner wants motion sooner, those two can move ahead.

## 8. Approaches considered

| Approach | Trade-off | Pick |
| --- | --- | --- |
| **A. Walls on the DM's device, send fog; later send filtered walls for lighting** | Safe first steps with no SQL. Lighting needs a migration later. | **Yes.** |
| **B. Send all walls to every player from the start** | Simplest sync, and smooth sight on phones. Leaks room layout to anyone who looks at the traffic. | No. |
| **C. The DM's device sends each player a finished vision picture** | No wall data on player devices. Heavy traffic on every move and lag on phones. | No. |
| **D. Use a ready-made engine (a Foundry-like library)** | Less math to write. Adds a large dependency and bundle cost on phones, and fits our grid and sync badly. | No. The math is small and we already own the grid. |

## 9. Open questions for the owner

1. **Order.** Is the four-step order right, or do you want motion (token glide, door swing) before lighting? My pick: keep the order, and offer token glide as an early extra. It is small and works on its own.
2. **Do player tokens each have their own view?** Today the party shares one fog. My pick: one shared fog for the party, with each player's own light drawn on their own phone in step 3. Per-player fog is a bigger job.
3. **Is it acceptable to send walls to players in step 3?** My pick: yes, only walls the party has explored, with secret doors sent as plain walls. The safer option has the DM's device send finished pictures, but it is slow on phones.
4. **Should closed doors ever be seen through?** My pick: never. Windows (a wall kind) let light through later.
5. **Darkvision source.** My pick: read the number from the character's senses text, and let the DM override per token. The alternative is a number field on every character.
6. **Motion switch for the table.** My pick: respect each person's device setting, and add one DM switch **Reduce effects for everyone** for slow phones. Is that enough?
7. **A wall drawing tool.** Maps made without Dungeondraft have no walls. My pick: not in steps 1 to 4. Add a small "draw a wall" tool as a later ticket if you also run maps from other sources.
8. **Re-import.** If you fix a wall in Dungeondraft, how should re-importing work? My pick: import into a new scene only in step 1, then add "Replace walls on this scene" later so tokens and fog stay.
9. **Real files.** Please send one or two `.dd2vtt` exports (your largest included) so I can check the format and the size limit (my pick is 80 MB) against real maps.
10. **Link a wall door to a door token.** My pick: not in these steps. Say if "open the tavern door, offer the tavern map" is something you want.
11. **Does walls block walking?** My pick: not yet. The range ring could stop at walls later by reusing `rangePath`.
12. **Baked lighting.** Many Dungeondraft maps are exported with light already painted in. My pick: let the DM choose on import whether to keep our lights on top, with "off" as the default for a baked map.

## What I could not verify

- The exact `.dd2vtt` field names and units. I wrote them from my understanding of the Universal VTT format, with no sample file to hand. Step 1's first ticket must test against a real export.
- Real map sizes, so the 80 MB limit and the 25 MB phone warning are guesses.
- Phone speed. There is no iOS Simulator here.
- The Realtime message size limit for the `shared_scenes` row when fog or walls are large.
- Whether D&D Beyond imports always fill the "Darkvision N ft." text. Characters made by hand may not have it.
- No code was run. Everything above comes from reading the files named in "What the code does today".
