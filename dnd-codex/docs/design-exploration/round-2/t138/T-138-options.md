# T-138: Player notebook chips and characters

Status: exploration, with the Stitch comparison. Nothing is built. The owner picks one chip option and one
character option, then a helper session builds them.

Mockups (static HTML, open in a browser):

- [chips-options.html](chips-options.html)
- [characters-option-1-npc-style.html](characters-option-1-npc-style.html)
- [characters-option-2-strip.html](characters-option-2-strip.html)
- [characters-option-3-gallery.html](characters-option-3-gallery.html)

## What the code does today

- The notebook (`PlayerNotebook` in `src/pages/PlayerNotesPage.tsx`) filters with
  `.nb-chips`, which sets `flex-wrap: wrap`. Six chips (All plus five sections)
  with counts wrap to two lines at 390 px.
- A character is a `PlayerNote` with `section: 'character'`. The sheet lives in
  `note.characterData` (a `CharacterSheet`). The notebook creates one through
  **New → Add page** like any other note. The page also shows only the first
  character in a spotlight card with a generic user icon.
- `CharacterSheet` already has `imageId` (local StoredImage) and `avatarUrl`
  (D&D Beyond), but the editor has no upload control. `avatarUrl` is the only
  image the sheet header renders.
- The Me tab (`MeTab` in `PlayerSessionDock.tsx`) lists **every** character note
  and matches a combat row by name. `PlayerInitiativePanel.tsx` reads the same
  notes for the Join form.
- NPCs use `MasterDetail`, `EntityImage` (crop dialog with token preview),
  `TokenIconPicker`, and `tokenImageId` in `src/lib/npcTokenArt.ts`
  (explicit icon, then portrait, then automatic icon).
- A player's token on the map is a DM-side scene token with `controlledBy`. The
  live payload carries its image as `portrait` (`liveTokensForBoard` in
  `src/auth/liveScene.ts`). The player's own StoredImage never reaches that token
  today. See "Portrait as token art" for what that means.

## Filter chips

All three options keep the filter in one place and fit 390 px. They assume the
Character chip goes away (characters leave the notebook in options 1 and 3; in
option 2 the strip replaces the chip).

| Option | What it is | Effort | Notes |
| --- | --- | --- | --- |
| **A. Underline tabs** (recommended) | One row of text tabs with the count in faint type. Selected tab gets a 2 px accent underline. The row scrolls sideways with an edge fade if it overflows. | Small (CSS plus two lines of markup) | Calmest selected state. Counts stay visible. Scales to a sixth section. |
| B. One drop-down | A single "Showing: All 14 ▾" button that opens a menu. | Small | Always one line. Costs a tap and hides the counts. |
| C. Icon segmented control | Five equal cells with the section icon over a short label. Selected cell has a soft fill. | Small | Matches the row icons. Tight at 390 px, and the emoji icons will move with the planned emoji-to-icons work. |

Do not remove the section groups in the list. The chips stay a filter, and the
group headings carry the counts in option C.

## Characters

### Option 1: NPC-style (recommended)

A **Characters** tab in `PlayerNav`, beside Notes and Story. Layout is
`MasterDetail`: a list with **New character** and rows (portrait, name,
species/class/level, a star for the active character). The detail pane mirrors
`NpcEditor`: `EntityImage` (portrait, crop dialog, token preview), name, species,
class and level, `TokenIconPicker`, tags, a rich-text description, then the sheet
(`CharacterSheetView` and `CharacterSheetEditor`, with `DdbImport` in the sheet
header). Delete sits at the bottom, as on NPCs.

- **One or several characters:** several. The list is the source of truth, so
  there is no cap. An `activeCharacter` flag on the campaign (see below) marks the
  one live sessions use. With one character, that character is active with no
  setup.
- **Where the sheet opens:** inside the detail pane, collapsed by default on
  phones and expanded on desktop. The sheet header shows the portrait.
- **How the Me tab finds the active character:** `MeTab` and
  `PlayerInitiativePanel` read the active character first, then fall back to the
  most recently edited one. Today they list all of them and match by name, which
  breaks when two characters share a first name. The Join form pre-selects the
  active character.
- **Upload control position:** left of the name fields, as on NPCs. On a phone it
  becomes a round 84 px portrait with a camera button on its corner, above the
  name.
- **DDB import:** unchanged, in the sheet header. Import fills the portrait from
  `avatarUrl` only when no portrait exists, and the player can replace it.
- **Demo:** the demo player note (Thalia) becomes the first row. The demo needs a
  bundled portrait so the crop and token behavior can be tested without an
  upload. Uploads in the demo stay local, as for the NPC demo today.
- **No data loss:** additive only. Existing `section: 'character'` notes become
  the characters, so nothing migrates. Add optional fields on `PlayerNote`
  (`imageId`, `tokenIcon`, `species`, `isActive`). They are non-indexed, so there
  is no Dexie store version. The notebook keeps showing old character notes in
  its list until the release that moves them, then stops filtering them in.
  Because dev and live share one database, the old release keeps working: it
  ignores the new fields.
- **Effort:** medium. New page and nav entry, a `CharacterEditor` modeled on
  `NpcEditor`, the active-character rule, and demo seed. The portrait to token
  step is the largest unknown (below).

### Option 2: Portrait strip in the notebook

Characters stay on the Notes page. A strip of portrait cards sits above the
search box. Selecting one opens the same editor as option 1 in the notebook's
right pane.

- One or several: several, with a trailing **Add** tile.
- The sheet opens in the right pane, as now.
- Me tab: same active-character rule as option 1.
- Upload control: beside the name in the right pane.
- No data loss: same as option 1.
- Trade-off: the strip costs about 90 px of height on a phone, and the notebook
  page does two jobs. It is the smallest change to navigation.
- Effort: medium (strip plus the editor, but no new page).

### Option 3: Portrait gallery page

A **Characters** tab shows large portrait cards (a character-select screen).
Click a card for a full-page editor with a back button.

- One or several: best for one to three characters. Gets sparse with one.
- The sheet opens on the full-page editor.
- Me tab, upload control, and data safety: same as option 1.
- Trade-off: it is the most visual, but it shares no layout with NPCs, so it
  works against the shared-component goal.
- Effort: medium to large (new card grid, new editor layout).

### Comparison

| | 1. NPC-style | 2. Strip | 3. Gallery |
| --- | --- | --- | --- |
| Reuses NPC patterns | Most | Editor only | Least |
| Phone cost | List, then detail | Strip above the list | Grid, then detail |
| New nav entry | Yes | No | Yes |
| Notebook stays focused on notes | Yes | No | Yes |
| Effort | Medium | Medium | Medium to large |

## Portrait as token art

The precedence the owner asked for is explicit icon, then portrait, then
automatic icon. For a player this needs one decision first.

The player's map token is created and stored on the DM side. The live payload
sends `portrait` for tokens, and that value comes from the DM's data. The
player's own StoredImage lives only in the player's browser, so by default the
DM's map and other players' maps would not see it. The player's own device could
show it, because it can look up the active character's `imageId`.

Options for getting the image to everyone:

1. **Player-side only.** The player sees their portrait on their own token (the
   live board resolves `controlledBy === me` to the active character). The DM and
   other players keep the icon or initials. Cheapest. No schema or RPC change.
2. **Share a small copy.** When the player joins initiative or presses a
   **Share portrait with the table** switch, send the cropped image (about 10 to
   30 KB) through a new additive column or table the DM's scene reads. Needs a
   migration, an RPC, and the same privacy review the NPC portrait share got.
3. **DM picks.** The DM links a player token to the player's character and the
   image rides on `controlledBy`. Highest effort. Not recommended.

Recommendation: ship option 1 with the character area, and build option 2 as a
follow-up ticket once the owner confirms the table should see portraits. The
precedence helper can be generalized from `tokenImageId` (one function takes
`{ imageId, tokenIcon, name }`), so both paths reuse it.

## Ideas to share code with the DM-side NPC page (write-up only)

Nothing here is proposed for this PR. Each item is optional.

- **`EntityEditorShell`**: portrait, name, subtitle fields, `TokenIconPicker`,
  tags, description. `NpcEditor` and `CharacterEditor` each pass a few props
  (label names, extra fields, delete handler). Saves the most duplication.
- **`EntityListRow`**: round portrait, title, subtitle, trailing badge. The NPC
  list shows only a text title today, so NPCs gain a portrait thumbnail for free.
- **A shared token-art helper**: one `tokenArtFor(entity, scene token)` replaces
  `tokenImageId` for NPCs and the new player rule.
- **`useAutosave(update, deps)`**: both editors hand-roll a 500 ms debounce.
- **Active marker**: a list star would also work for the DM ("primary villain" on
  a pinned NPC). Discuss only.

## Stitch comparison

Stitch project `3001628419515250115` ("DnD Player Notes Redesign", design system
"Obsidian Grimoire", the one the T-124 round used). The generation calls timed
out on the client, but the screens finished afterward. Screenshots are saved here:

- [stitch-characters-desktop-a.png](stitch-characters-desktop-a.png) ("Characters — D&D Codex")
- [stitch-characters-desktop-b.png](stitch-characters-desktop-b.png) ("My Characters — Frozen City")
- [stitch-notebook-mobile.png](stitch-notebook-mobile.png) ("Player Notebook - Frozen City", 390 px)

The HTML exports are large (about 40 KB each) and stay in the Stitch project;
open the screens by title there. Stitch output is inspiration, not a spec. It
invented AI portraits, changed Thalia's class on the mobile screen, and added
themed copy ("Unsealed Notes", "Draft Backup Hero"), which the table ignores.

What Stitch did, in short: it drew the NPC-style option almost as in option 1
(list with New button, portrait editor, token swatch, tags, description,
collapsible sheet), which supports the recommendation. On the phone it kept the
filter on one scrolling line and moved characters to a card strip at the bottom.

| Stitch suggestion | Mark | Why |
| --- | --- | --- |
| List row shows level badge and a one-line "HP 24/24 · AC 15 · Init +3" | Adopt | Cheap, and the sheet already holds these values. |
| Star on the avatar of an inactive character to **Set active** (one tap) | Adopt | Matches the active-character rule and is more discoverable than a hidden toggle. |
| Gold "Active session character" badge in the editor header | Adopt | Tells the player which sheet the Me tab uses. |
| Round avatar in list rows, with a ring on the active one | Adopt | Core of the portrait goal. |
| Token swatch as a two-way toggle: **Cropped portrait** or **Custom icon**, with a 1×1 footprint label | Discuss | Clearer than today's swatch row, but `TokenIconPicker` is shared with NPCs, so change both or neither. |
| Portrait hover overlay with Change and Remove | Skip | No hover on touch devices. Keep visible buttons. |
| Hint text under the portrait: "Circle crop exported for the token" | Adopt | Explains why the crop dialog shows a token preview. |
| Autosave status line ("Saved 2 minutes ago") | Adopt | The notebook already has `NotesSaveStatus`. NPCs only say "Autosaves as you type." Use it on both. |
| Sheet header summary line (proficiency, key features) next to a D&D Beyond Sync button | Adopt | Lets the sheet collapse on a phone and still say something. |
| Sheet vitals strip: AC, HP, speed, initiative, passive perception, proficiency | Discuss | Check which of these `CharacterSheetView` already shows. Initiative and passive perception look missing. |
| Spell-slot pips on the sheet | Skip | New feature, not part of T-138. |
| Duplicate character button | Discuss | Useful for a backup hero. Small effort. |
| Export JSON button | Skip | The Backup page already exports. |
| Empty state with Import from D&D Beyond and a second import option | Adopt | Two actions only: New character and Import from D&D Beyond. Skip the JSON import. |
| Roster search box and filter button on the character list | Skip | With one to four characters it is clutter. |
| "Party roster weight" ring widget | Skip | Not a player need. |
| Tag chips with a close icon and a count | Skip | `TagInput` already does this. |
| Mobile: distinct **Characters** pill at the end of the filter row, after a divider, that jumps to the strip | Discuss | Fits option 2. With option 1 the same pill could link to the Characters tab, so players who look for characters in the notebook still find them. |
| Mobile: characters as a horizontal card strip with HP and a **Switch** action | Adopt (option 2 only) | This is the option 2 strip, with HP added. |
| Mobile: bottom navigation bar | Skip | The app has top tabs and a drawer. Out of scope. |
| Mobile filter: pills in one scrolling row, no counts | Adopt | Confirms chip option A (counts stay, as the underline variant). Stitch used filled pills; the underline keeps the selected state calmer. |

## Recommendation

- **Chips:** option A, underline tabs.
- **Characters:** option 1, NPC-style, on its own **Characters** tab.
- **Token art:** player-side portrait with the character area; the shared
  portrait as a follow-up.
- **Order of work:** one helper builds chips (small, no dependencies). A second
  helper builds the Characters tab and portrait. The shared-editor refactor waits
  until after both ship, so the two PRs do not conflict.

## Open questions for the owner

1. Should the DM and other players see a player's portrait on the map? (Decides
   the token-art follow-up and its migration.)
2. Should a player be able to have more than one active character per
   campaign (for example, a party of two)? The mockups assume one.
3. Do you want NPCs to gain list thumbnails now, as a small DM-side change in the
   same PR as option 1?
