# Battle map walls, lighting and vision (T-245)

Status: **design only**. Nothing is built, committed to the app, or applied to the database. No SQL file is attached.
Date: December 17, 2026. Base: `origin/dev` at `2c1d57f`.

## Summary

The owner draws maps in Dungeondraft and wants the battle map to work more like Foundry VTT: walls that block sight, doors that open, torches that light a room, and a little motion.

The recommendation, in one paragraph: ship it in four steps, each useful alone, plus a wall editor that ships right after step 1. **Step 1** imports a Dungeondraft Universal VTT file (`.dd2vtt`) and keeps its walls, doors and lights on the scene. The DM sees them drawn on the map. Players see no change. **Step 1B** is a wall and door editor, so the DM can fix imported walls and draw walls on maps that have none. **Step 2** turns walls into automatic fog: the DM's device works out what the player tokens can see and adds it to the fog the app already has. **Step 3** adds real lighting and vision (darkness, torches, darkvision and other senses) on a canvas layer. **Step 4** adds motion: tokens glide, doors swing, flames flicker.

Only step 3 needs SQL. It is one additive migration. Steps 1, 1B, 2 and 4 need none.

## Owner decisions so far

The owner answered the first round of questions. These are settled:

- The order (import, then fog, then lighting, then animation) is fine.
- The party shares one fog for now. Per-person fog comes later, next to the shared fog (section 3).
- Vision must not be darkvision only. The data model covers darkvision, blindsight, truesight, devil's sight and magical darkness (section 4).
- Players' phones get wall geometry for areas the party has explored. Explored walls are drawn normally, not fogged.
- Nobody sees through a closed door. Windows come later.
- Darkvision is read from the sheet's senses text, with a per-token DM override.
- A wall drawing and editing tool is wanted, not optional. It has its own step (1B).

Every other pick in this doc is a **working decision**: it stands unless the owner objects. Section 9 lists them.

## Goals, non-goals, anti-goals

### Goals

- A DM who builds a map in Dungeondraft exports one file, imports it, and gets a playable map: the picture, the grid, walls, doors and lights, with no hand tracing.
- Players only see what their characters could see, and the DM does not have to paint fog by hand.
- The DM stays in control. Every automatic result has an override.
- It works on an iPhone and on the DM's laptop.

### Non-goals

- Copying Foundry feature for feature. We skip its module system, weather, tile layers, darkness-sensitive effects and animated map backgrounds.
- A Foundry-grade wall editor (curved walls, one-way walls, per-wall sound rules). Step 1B is a small editor: draw, move, delete, and set a type.
- Blocking token movement with walls. Today the range ring walks around props that block (`src/lib/rangePath.ts`). Walls could feed it later, but that is not part of these steps.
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

A `.dd2vtt` file is JSON text. Dungeondraft writes it from **File → Export → Universal VTT**. The field names and units below are confirmed against three real exports from the owner (`Tavern Interior`, `Dungeon 1`, `Desert_Camp_1`). All three are `format` 0.3 and have the same top-level keys.

| Key | What it holds (as seen in the real files) |
| --- | --- |
| `format` | A version number (0.3 in all three files). |
| `resolution` | `map_origin` (`{x, y}`, 0 and 0 in all three), `map_size` (`{x, y}` in **grid cells**: 16 by 10, 11 by 8, 35 by 20) and `pixels_per_grid` (100 in all three). |
| `line_of_sight` | A list of polylines. Each polyline is a list of `{x, y}` points. Points are in **grid units** (fractions allowed), not pixels. The files have 4 and 10 polylines. Some are closed boxes that run outside the map (for example from -1 to 12). The tavern lines are open and may run to the map edge. |
| `objects_line_of_sight` | Same shape as `line_of_sight`, for objects. Empty in all three files. |
| `portals` | Doors. Each has a `position` (`{x, y}`), `bounds` (the door's two end points), `rotation` (radians), `closed` (true in every file) and `freestanding` (false in every file). Four in the tavern and in Dungeon 1. None in the desert camp. |
| `lights` | Each has a `position` (`{x, y}`), `range` (in grid cells: 8 and 5 in the files), `intensity` (0 to 1: 0.5 and 0.7), `color` (an 8-digit hex string with **alpha first**, such as `ffeccd8b`) and `shadows` (true). Three in the tavern and two in Dungeon 1. None in the desert camp. |
| `environment` | `baked_lighting` and `ambient_light` (an alpha-first hex color). `baked_lighting` is **true** and `ambient_light` is `ffffffff` in all three files. |
| `image` | The map picture as base64 text. It is a PNG in all three files. |

The desert camp is an outdoor map with **no walls, no doors and no lights**. The import must work for a file like that, and it shows why the app needs its own wall tool (step 1B).

### What we keep, map, and ignore

| Keep and map | How |
| --- | --- |
| `image` | Decode to a file, run it through `processImageFile(file, MAP_MAX_DIM)` (the PNG becomes a WebP), and store it like any other map image. |
| `resolution.pixels_per_grid` | Becomes `grid.cellPx` after the image is scaled. `offsetX` and `offsetY` are 0, because Dungeondraft's grid starts at the map's corner (`map_origin` is 0, 0 in every file). If `map_origin` is ever not 0, we shift all coordinates by it. |
| `map_size` | Columns and rows. We still store `width` and `height` in pixels as today (`map_size × pixels_per_grid`, then scaled). |
| `line_of_sight` and `objects_line_of_sight` | Wall segments, in fractional cells. Each polyline becomes two-point segments. Segments that lie entirely outside the map are dropped. Segments that cross the edge are kept, because they still block sight inside the map. |
| `portals` | Wall doors (section 2). `bounds` gives the two ends. `rotation` is not needed, because the ends already give the angle. `closed: true` becomes `open: false`. |
| `lights` | Light sources (section 2), **off by default** (see "Baked lighting"). `range` in cells times 5 ft is the dim distance. Half of it is the bright distance. `color` is converted from alpha-first hex (`ffeccd8b`) to `#eccd8b`. |

| Ignore | Why |
| --- | --- |
| `environment.baked_lighting` and `ambient_light` | We read `baked_lighting` once, to set the lighting defaults (below). We don't use `ambient_light`, which is plain white in every sample. |
| `intensity` and `shadows` | Foundry-style falloff curves don't map to D&D bright and dim light. Every light casts shadows from walls. |
| `freestanding` and `rotation` on portals | The two end points say everything we need. |
| Unknown keys | Ignored, so a newer Dungeondraft version doesn't break the import. |

Pick (working decision): **store walls in grid cells, not pixels.** Tokens, templates and fog already use cells, so walls ride along when the DM re-aligns the grid. It also means the image can be downscaled without touching any wall. Dungeondraft already uses grid units, so the import needs no pixel math.

### Baked lighting

Dungeondraft **paints the light into the image** (`baked_lighting` is true in all three files). If our renderer also drew these lights, every torch would glow twice. So:

- **Imported lights come in switched off** (`on: false`), and the scene's lighting starts **off**. Players see the image exactly as Dungeondraft drew it, and fog works as in step 2.
- **How the DM turns ours on (step 3):** a scene switch **Dynamic lighting** (off by default), and a switch on each light. The import summary says so: "These lights are already painted into the picture. Our lights are off. Turn on Dynamic lighting to use them."
- **What darkening looks like on top of a baked image.** Our layer darkens everything outside the lit circles and the players' vision. The painted glow stays in the picture underneath. A torch's painted glow plus our circle can look like a brighter spot on a dim room. To keep it clean, the DM can use a darkness around 30 to 50 percent, so rooms stay readable and the painted light is still visible. A map made with no baked light can use full darkness with no double glow.
- **Preview.** A DM-only toggle shows the picture with and without our layer, so the DM can judge the look before the session.

### Large files and image limits

The three real files are **0.6, 1.4 and 5.4 MB**. The largest map is 35 by 20 cells at 100 pixels, which is 3500 by 2000 pixels, well under the 6144 pixel limit. So the earlier 80 MB guess was far too high.

- **Warn above 25 MB.** Show: "This file is large. It may be slow to import, especially on a phone." The DM can continue.
- **Refuse above 60 MB.** Show: "This file is too big. In Dungeondraft, export at a lower pixels-per-square, then try again." Working decision. It is several times the biggest real file and keeps an iPhone from running out of memory.
- **Don't build a data URL for the whole file.** Read the file as text, parse the JSON, then turn the `image` string into a `Blob` in chunks, and hand it to `processImageFile`. This avoids holding three copies of the big string at once.
- **Image size.** `processImageFile(file, MAP_MAX_DIM)` caps each side at 6144 pixels and writes WebP, as the library and "my maps" do (the library design also caps the stored map image at 10 MB). If the image is scaled by a factor `s`, `cellPx = pixels_per_grid × s`. Walls don't change because they are in cells.
- **Progress.** Show "Reading file", "Converting image", "Saving" so a slow import doesn't look frozen.

### Where the picture is stored

The same as every battle map today. No new storage:

1. `createImage` saves the WebP data URL in Dexie, which stays on the DM's device. The demo blocks it already (`blockDemoWrite`).
2. The existing helper in `BattleMapPage.uploadMap` uploads the file best effort to the private `battlemaps` bucket and sets `storagePath`, so players get it for live play.
3. The `.dd2vtt` file itself is **not** kept. Only what we use is stored. This keeps the base64 copy out of the database.

### Import flow, as the DM sees it

1. In **Battle map**, choose **Import Dungeondraft map**.
2. Pick the `.dd2vtt` file.
3. A summary appears: "Map 16 × 10 squares. 4 wall lines, 4 doors, 3 lights." with two checkboxes, both on: **Import walls and doors**, **Import lights**. For a file with none, it says "No walls, doors or lights. You can draw walls with the Edit walls tool." Lights are off after import (see "Baked lighting").
4. **Import** creates a new scene. Tokens and fog start empty. Re-importing into an existing scene comes with step 1B (**Replace walls from a new import**).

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
  /** A light is on or off. Lights imported from Dungeondraft start off, because that
   *  program paints its light into the picture. */
  on?: boolean
  /** 'light' (default) or 'darkness' (magical darkness, such as the Darkness spell). */
  kind?: 'light' | 'darkness'
}
```

Walls from Dungeondraft arrive as long polylines. We split each into two-point segments when we store them, so every later step handles one simple shape.

A token can also carry light and sight (step 3):

```ts
interface SceneToken {
  // ...existing fields...
  /** A torch or lantern this token carries. */
  light?: { brightFt: number; dimFt: number; color?: string; flicker?: boolean }
  /** What this token can see with. Unset on a character = read from its sheet.
   *  The DM can override any value. Unknown keys are kept, so new senses need no migration. */
  vision?: TokenVision | null
}

interface TokenVision {
  /** false = this token gives the party no sight (a hireling, a prop). Default true for player tokens. */
  sees?: boolean
  /** Normal sight. Unset = unlimited in light. */
  sightFt?: number
  /** Sees dim light as bright and darkness as dim, out to this range. */
  darkvisionFt?: number
  /** Senses nearby things without seeing. Ignores walls only for creatures it can reach; see section 4. */
  blindsightFt?: number
  /** Sees in all darkness (magical too), through illusions. */
  truesightFt?: number
  /** Sees in any darkness, magical darkness included. */
  devilsSightFt?: number
  /** Senses through the ground. Reserved; drawn as a map overlay later. */
  tremorsenseFt?: number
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

A **link** between the two is possible later. A wall door could carry an optional `doorTokenId`, so opening the front door of the tavern also offers to open the tavern map. I leave it out of the four steps (working decision 10 in section 9).

### What is stored where

| Data | On the DM's device (Dexie) | Syncs to the cloud with the scene | Reaches players |
| --- | --- | --- | --- |
| The map picture | Yes. | Existing `battlemaps` upload. | Yes, as today. |
| `walls`, `wallDoors`, `lights` (full set) | Yes, inside the `Scene` record. This is a new optional field in an existing JSON record, so there is no new Dexie store and no Dexie version change. | Yes, through the existing scene records sync (the data is just more JSON in the same record). | **Step 1 and 2: no.** Step 3: a filtered copy (see below). |
| Fog (`revealed`) | Yes. | Yes. | Yes, as today. |
| Token `light`, `vision` | Yes. | With the scene. | Step 3: only the fields the lighting needs, never the notes or links. |
| Door state (`open`) | Yes. | With the scene. | Step 3: with the filtered wall copy. |

### Do players get wall geometry?

**Steps 1 and 2: no.** The DM's device does the sight math and sends only the result, which is the same fog list as today (`revealed` cells) plus the tokens that are on visible cells. Nothing new reaches a player's device, so there is nothing new to leak.

**Step 3: yes, but only the walls the party already knows.** A player's phone needs walls to draw its own view smoothly. Sending the whole map's walls would let a player read the shape of rooms they haven't entered, for example by opening the app's network traffic. My pick:

- The DM's device sends a wall piece only if one of its ends touches a cell in the explored (revealed) area.
- A **secret** door is sent as an ordinary wall until the DM reveals it.
- **Plainly:** a player's phone receives wall geometry only for areas the party has explored. Explored walls are drawn normally on the player's map. They are not fogged or hidden. A wall in an area the party hasn't reached is never sent.
- The player's copy has no ids that link to DM notes, no names, and no tokens.
- Light sources are sent only when they are on and either in or next to the explored area.

This still shows a player a wall they have seen. It does not show a room they haven't. A player who tries hard could see where explored walls end, but that is what the character would see too.

The other option is to send no walls and have the DM's device send a finished picture of what each player sees. It is safest, but it costs many messages while a token moves and breaks smooth light on a phone. I don't recommend it. The owner approved sending explored walls.

**Hidden tokens stay hidden.** The DM's device keeps filtering tokens before they are sent, as `playerVisibleTokens` does now. In step 2 that filter also checks the current line of sight, so a monster in an explored room that no player can see right now is not sent at all.

### What needs SQL

The `migration-handoff` skill requires additive changes only. Here is the full list.

| Step | SQL needed? | Why |
| --- | --- | --- |
| 1. Import | **No.** | The new `Scene` fields are optional JSON inside records that already sync (the account records channel). No Dexie store changes, so no Dexie version bump. The picture uses the existing bucket. Nothing is sent to players. |
| 1B. Wall and door editor | **No.** | Edits the same optional scene fields as step 1. Nothing new is sent to players. |
| 2. Automatic fog | **No.** | The result is the existing `shared_scenes.fog` JSON column. The `auto` flag lives inside that JSON. Old clients read `revealed` and ignore the rest. |
| 3. Lighting and vision | **Yes: one migration.** | Players need the filtered walls, doors and lights, and tokens need to carry light. Proposed, all nullable and additive: `shared_scenes.walls jsonb`, `shared_scenes.wall_doors jsonb`, `shared_scenes.lights jsonb`, `shared_scene_tokens.light jsonb`, `shared_scene_tokens.vision jsonb`. Vision is one JSON column on purpose: a new sense later is a new key, not a new migration. Each `add column if not exists`. No drops, no renames, no NOT NULL. A test file in `supabase/tests/` ends in `ROLLBACK`. The row-level policies on both tables already cover new columns. |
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

### Per-person fog, added later

The owner wants shared fog now, and per-person fog later, next to it (for example, what one player sees behind a door that only they looked through). Step 2 is built so this is an addition, not a rewrite:

- **Step 2 already works per token.** The sight function takes one token and returns the cells it sees. The shared fog is just the union of every player token's cells. Per-person fog keeps each token's (or each player's) set apart instead of merging them.
- **Storage.** The shared fog stays as it is (`fog.revealed`, the party's combined memory, which everyone gets). Per-person fog adds a second layer: `fog.byPlayer`, a map from player id to a list of extra cells only that player has seen. The DM's device keeps all of it. A player receives only the shared list and their own list, never another player's.
- **What a player sees** is the shared fog plus their own layer. Today's behavior is the case where every player's own layer is empty, so a scene without per-person fog looks exactly the same.
- **Sync.** A player must not receive another player's list, so the DM's side can't put every list in the one shared row. It needs either one row per player, or one extra table with a row per player and a row-level rule that a player reads only their own row. That is a **later migration**, additive, and not part of these steps. It is the only SQL per-person fog needs. Until then the DM's device can keep the layers in memory and on the DM's scene record, which already syncs only to the DM.
- **Senses fit in.** Each token's sight uses its own `vision` (darkvision, blindsight and the rest), so two players in the same room can already see different distances. Per-person fog only changes what is remembered and shown, not how sight is computed.
- **What it doesn't change.** The sight code, the walls, the doors and the manual fog tools all stay as they are.

### Override summary

The DM can always: pause it, paint over it, reveal all, reset, open or lock any door, mark a door secret, or turn it off. Nothing automatic is permanent.

## 4. Lighting and vision (step 3)

### Rules in plain words

This follows the D&D 5th edition rules, not Foundry's exact numbers.

- A **light source** has **bright** light out to one distance and **dim** light out to a second distance. A torch is 20 ft bright and 40 ft dim. A lantern is 30 and 60. A Light cantrip is 20 and 40.
- The map has a **darkness level**. In a dark scene, only lit areas are visible without darkvision.
- A token **sees** a cell if (1) there is a clear line from the token to the cell, and (2) the cell is lit (by a source, or by the ambient level), or the cell is within the token's **darkvision** range.
- **Darkvision** treats dim light as bright and darkness as dim, out to its range.
- **Blindsight** perceives everything inside its range, lit or not. Walls and closed doors still stop it in step 3, as they stop sight.
- **Truesight** sees in darkness, magical darkness included, out to its range.
- **Devil's sight** sees in darkness, magical darkness included, out to its range, like truesight but without seeing through illusions. For lighting the two behave the same.
- **Magical darkness** (the Darkness spell, a darkness area) is a **light source with a darkness flag**: its radius is dark, and normal darkvision can't see into it. Only devil's sight and truesight can. It is part of the same list of sources, so it needs no separate system (`SceneLightSource.kind: 'darkness'`).
- **Tremorsense** is reserved in the data. Step 3 doesn't draw it.

**Why the data isn't just "darkvision".** Each sense is its own range on `TokenVision`, and the visibility code asks one question per cell: "Does this token have any sense that reaches this cell under this light?" Adding a sense later is a new case in that one function and a new key in the JSON. It doesn't change the sync, the columns or the other senses.
- Everything stays in feet and converts through the grid's `cellPx`, so it matches the range rings.

### Where the numbers come from

| Input | Source |
| --- | --- |
| Lights from the file | Dungeondraft `lights`. Range in squares times 5 ft is the dim distance. Bright is half of it. The DM can edit both. |
| Lights placed by hand | A **Light** tool in the board toolbar. Click the map, choose a preset (Torch, Lantern, Light cantrip, Campfire, or custom). |
| A light a token carries | The token's `light`. The light moves with the token. |
| Vision range | One default for everyone (normal sight in lit areas is unlimited). |
| Senses | Parsed from the character's `senses` text into `vision`: "Darkvision 60 ft." gives `darkvisionFt: 60`, and the same for blindsight, truesight, tremorsense and devil's sight. The DM can override any value per token. If nothing is found, the token has normal sight only. |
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

**Reduced motion.** Use the existing `useReducedMotion`. When on, tokens move instantly, doors change state with no swing, lights hold steady and fog changes don't fade. The map is just as usable, only still. There is also a DM setting to turn effects off for everyone at the table (working decision 7 in section 9).

The existing back arrow on the detail map was tuned to 0.225 s (T-244). I use that as the feel for the other short motions.

## 6. Performance and devices

### Rendering

- **Step 1** draws walls, doors and lights as an SVG overlay for the DM only. Even a big map has a few hundred line pieces, which SVG handles easily.
- **Step 2** keeps SVG. The fog is still cells, so the existing mask works. No canvas needed.
- **Step 3** adds one `<canvas>` layer above the map, below tokens, for light. SVG masks with radial gradients per light get slow on phones. The canvas does this:
  1. Fill with the darkness color.
  2. For each light, build its visibility polygon, clip to it, and paint a radial gradient with "erase" mode so the light cuts through the dark.
  3. Combine with each player's own vision (darkvision and the other senses) the same way.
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

Each step ships alone and the next doesn't depend on a later one. Step 1B ships after step 1 and before step 2. Sizes: small, medium, large.

### Step 1: Import with walls, doors and lights stored and drawn

- **The owner sees:** an **Import Dungeondraft map** button. A new scene with the picture and grid in the right place. A toggle **Show walls, doors and lights** that draws them over the map for the DM. Clicking a door opens or closes it (drawn differently). Players see no change.
- **Size:** medium.
- **Tickets (suggested):**
  1. Parse and check a `.dd2vtt` file (pure code, with tests; the three real files are the test samples, and one must be image-only).
  2. Import screen, progress, limits and the new scene.
  3. Store `walls`, `wallDoors` and `lights` on the scene (types and tests).
  4. Draw them for the DM, plus the door click.
- **Risks:** memory on phones (the real files are small, so this is low). Closed boxes that run past the map edge must not break anything. An image-only file must still import. Imported lights stay off, so the DM isn't confused by double light.
- **SQL:** none.

### Step 1B: Wall and door editor

- **The owner sees:** an **Edit walls** tool on the battle map. The DM can draw a wall by clicking points (it snaps to grid corners and edges, with a hold-a-key option for free placement), drag an end point, split or delete a piece, and draw a **door** on a wall. Click a wall or door to set its type: **wall**, **door**, **secret door**, **window** (stored now, used later), plus **locked** on a door. Works on imported walls too, so a bad wall from Dungeondraft can be fixed. A map with no walls (like the desert camp) gets walls drawn by hand, or none at all. Undo and redo for the edit session. Players see no change.
- **Size:** medium to large. The drawing, snapping and selecting is the bulk. It works on a phone with taps, but the tool is meant for a laptop.
- **Tickets (suggested):**
  1. Wall editing in code: add, move, split, delete and join pieces, with tests (pure functions).
  2. Draw and select on the board (snapping, handles, selection).
  3. Door tool and the type panel (wall, door, secret, window, locked).
  4. Undo and redo, and **Replace walls from a new import** on an existing scene (so tokens and fog stay).
- **Risks:** touch input on a small screen, and a wall piece drawn with a tiny gap that lets sight leak. The editor shows gaps (two ends that almost touch) and offers to join them.
- **SQL:** none. Walls are part of the scene record that already syncs.
- **Why before step 2:** automatic fog needs walls, and many maps have none.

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

- **The owner sees:** a darkness setting, a **Light** tool and presets (Torch, Lantern, Campfire), lights from the import (off until the DM turns on **Dynamic lighting**, because Dungeondraft paints its light into the picture), tokens that carry a torch, darkvision and other senses read from the character sheet, and a player view with real darkness, soft lit circles, and gray memory of explored rooms. A DM toggle shows what players see.
- **Size:** large.
- **Tickets:**
  1. The migration and test file (**the owner runs the SQL**), plus the filtered wall and light copy sent to players.
  2. The canvas lighting layer and the DM's view.
  3. The Light tool, presets and the token light field.
  4. Senses from sheets (darkvision, blindsight, truesight, devil's sight), per-token override, magical darkness, and the quality switch.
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

## 9. Decisions and open questions

### Decided by the owner

1. **Order.** The four steps stay in order. The wall editor (step 1B) is added after step 1.
2. **Fog.** One shared fog for now. Per-person fog is added later next to it (section 3). Vision covers darkvision, blindsight, truesight, devil's sight and magical darkness.
3. **Walls to players.** Approved. Players' phones get wall geometry only for areas the party has explored, and explored walls are drawn normally.
4. **Closed doors.** Never seen through. Windows come later.
5. **Darkvision source.** Read from the sheet's senses text, with a per-token DM override.
6. **Wall drawing tool.** Wanted. It is step 1B, with editing of imported walls and doors.

### Working decisions (these stand unless the owner objects)

7. **Motion switch.** Respect each device's reduced-motion setting, and add one DM switch **Reduce effects for everyone** for slow phones.
8. **Re-import.** Step 1 imports into a new scene. Step 1B adds **Replace walls from a new import** so tokens and fog stay.
9. **File limits.** Warn above 25 MB and refuse above 60 MB. The three real files are 0.6 to 5.4 MB.
10. **Door link.** A wall door does not link to a door token in these steps. A later change can offer "open the tavern door, offer the tavern map".
11. **Walls and walking.** Walls don't block token movement yet. The range ring could stop at walls later by reusing `rangePath`.
12. **Baked lighting.** Imported lights start off and Dynamic lighting is off by default, because Dungeondraft paints the light into the picture. The DM turns ours on per scene and per light.
13. **Per-person fog storage.** When it's built, it needs a later additive migration (one row per player). Not part of these steps.

### Still open

- **Window behavior.** A window lets light and sight through but stops a body. Should a later step let players see through a window into a lit room? My pick: yes, in a later step after step 3.
- **Replace painted light.** Should a DM be able to hide the painted light in an image? No tool does this without editing the picture. My pick: no, and keep the darkness slider at 30 to 50 percent on baked maps.
- **Blindsight through walls.** My pick: blocked by walls, as sight is, in step 3.

## What I could not verify

- **Field names and units** are confirmed against three real files (`Tavern Interior`, `Dungeon 1`, `Desert_Camp_1`), all `format` 0.3. I didn't read the files whole. Other Dungeondraft versions, a file with `objects_line_of_sight` filled in, or a file with `map_origin` not at 0, 0 are untested. The parser must ignore unknown keys and tolerate a missing section.
- **Real map sizes beyond these three.** The 25 MB warning and 60 MB limit are set well above the real files. Maps with larger grids could change this.
- **Phone speed.** There is no iOS Simulator here. The owner tests step 3 on their iPhone.
- **The Realtime message size limit** for the `shared_scenes` row when fog or walls are large.
- **Whether D&D Beyond imports always fill the "Darkvision N ft." text.** Characters made by hand may not have it. Other senses are even less likely to be there.
- **No code was run.** Everything else comes from reading the files named in "What the code does today".
