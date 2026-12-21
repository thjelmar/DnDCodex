# Demo mode

The demo lets you try signed-in-only features on the dev site and on PR previews,
where Google sign-in doesn't work. It runs on a throwaway local database and never
touches Supabase. The dev site and the live site share one database, so this
guarantee matters.

## How the demo is isolated

- `src/lib/demo.ts` sets a per-tab `sessionStorage` flag. `isDemo()` reads it.
- In the demo, `src/lib/supabase.ts` doesn't create a Supabase client at all. There
  is no auth call, no Realtime socket, no RPC, and no sync push.
- The demo uses its own IndexedDB (`dnd-codex-demo`), seeded from
  `src/data/demoSeed.ts`.
- The demo records `DEMO_SEED_VERSION` (in `src/data/demoSeed.ts`) in
  `localStorage` after it seeds. On each demo load, if the recorded version
  differs or a seeded campaign is missing, the demo database is wiped and
  reseeded. Only the demo database is touched. **Bump `DEMO_SEED_VERSION`
  whenever you change the seed**, or an already-open demo keeps the old data and
  can show "That campaign doesn't exist in this browser."
- `e2e/demo-isolation.spec.ts` and `e2e/demo-player-session.spec.ts` fail if the
  demo sends any request to the Supabase host.

## Enter the demo

1. Open the site while signed out and click **Try the live demo**.
2. The banner at the top confirms you're in the demo. **Exit to the real site**
   clears the demo.

## Try the DM side

1. On Home, open **The Hollow Crown** (the DM campaign), then open Run Mode.
2. The battle map, tokens, initiative, Start combat, **Ask players for initiative**,
   pings, the inspector, range ring, terrain, timer, and dice all work with nothing
   signed in. Combat state is local and nobody receives it.
3. To try walls and doors, open the **The Thornwood Lodge** map. It's the owner's own
   Dungeondraft map (`src/data/demoLodge.ts`), and you can edit its walls, and open,
   close, and lock its doors. It doesn't share state with the player demo.
4. The tool rail on the left of the battle map shows a short text label under each
   icon: **Select**, **Measure**, **Range**, **Fog**, **Areas**, **Token**,
   **Object**, **Full**, and **In play**. The first button reads **Notes** in Run
   Mode and **Exit** elsewhere.
5. To try area templates, open **Areas**, pick a shape, and place it on the map.
   Then press a template to select it. These controls appear for the DM only:
   - Drag the template to move it, or use the arrow keys.
   - Drag the round handle to rotate it, or click **Left** or **Right** in the
     **Selected area** bar to turn it 15 degrees. The keys `[` and `]` do the same.
     Circles don't rotate.
   - Click **Remove** in the bar to delete that one template. In the **Areas**
     panel, each template chip also has a **×** button that removes it.

## Try the player side (faux live session)

1. On Home, click **Try the player side in a faux live session**. You can also open
   the **Demo player: The Hollow Crown** campaign and join the live session.
2. The real player session page opens. It's wired to an in-memory fake of the
   live-session layer (`src/lib/demoLive.ts`) instead of Supabase.
3. The **Demo controls** strip (visible only in the demo, collapsible) plays the DM:

| Control | What it does |
| --- | --- |
| Ask players for initiative | Starts a "gathering" combat. Join with Thalia from the Initiative strip. |
| Start combat | Adds a goblin and a goblin boss, sorts the order, and starts round 1. |
| Next turn | Advances the turn. |
| Add a wolf | Adds an enemy with a random initiative. |
| End combat | Returns the Initiative tab to its empty state. |
| Ping the map | Sends a DM ping to the tabletop. |
| Damage 5 / Heal 5 / Toggle Prone | Changes the selected combatant. Enemies show a health marker, never HP. |
| Token arrows | Moves the selected token one cell. |
| Show a map with doors / Back to the cellar map | Shares the lodge map (`demo-scene-lodge`) or the cellar. |
| Open / Close (storeroom, bedroom, front door) | Swings a door on the lodge map. |
| Roll as the DM | Sends a DM dice roll to the table. |
| Stage a hidden enemy | Adds an enemy that players can't see yet (up to two). Its **Hide** and **Show** button switches it. Needs combat to have started. |
| Turn on / off dynamic lighting | Switches dynamic lighting on the lodge map. Only shows with the lodge map open. |
| Turn on / off automatic fog | Switches automatic fog on the lodge map. Only shows with the lodge map open. |
| Reset demo | Restores the faux session. |

A typical run: Initiative tab shows "No combat yet", click **Ask players for
initiative**, **Join initiative**, **Start combat**, then **Next turn** until the
**Your turn** banner appears, then **End turn**.

If combat starts and Thalia isn't in the order, the **Join initiative** button
on the map strip is highlighted and the **Initiative** tab shows a badge. Both
clear when Thalia joins or combat ends. To see it, click **Start combat** without
joining first, then join.

If Thalia joins in round 1 with an initiative that ranks above the combatant who
is acting, Thalia takes the turn. In later rounds, Thalia only slots into the
order.

### Me, Notes, and Handouts tabs

- **Me** shows Thalia's HP and a chip for each condition. Select a chip to turn
  that condition on or off on Thalia. Before Thalia joins the initiative order,
  the tab shows "Join initiative to set your own conditions" instead of chips.
  The chips change only Thalia's own row. In the demo the change stays in memory,
  because the demo makes no `set_my_conditions` call.
- To set conditions from the map, select Thalia's own token and click
  **Conditions** on its card. The card shows the same chips, and **Done** closes
  them.
- **Notes** is the session note, with a quick capture line above it. Type a line
  and press **Enter** or click **Add**. A leading character sets the type:
  `@` NPC, `#` place, `!` loot, `+` quest lead, `?` ask the DM. The **＋ NPC**,
  **＋ Place**, **＋ Loot**, **＋ Quest lead**, and **？ Ask DM** chips set it
  too. The entry appears at the top of the note. The note saves to the demo
  database.
- **Handouts** shows one sample handout.

### Player notebook and Characters

The player pages live under `/player/demo-player-campaign-0001`, which you can
open from the **Demo player: The Hollow Crown** campaign. Everything you save
there goes to the demo database.

1. Open **Home** in the player navigation. It's the notebook, and its list has filter chips: **All**, **Journal**,
   **Quests**, **People**, and **Loose**. Select a chip to show one section, and
   select it again to return to **All**.
2. Open the **Characters** page. Click **New character** to add one.
3. Click the star on a character to make it the active character. The active
   character shows the **Active in live sessions** badge, and the live **Me**
   tab and the Join initiative form follow it.
4. In the editor, click **Add portrait**, choose an image, and adjust it in the
   **Adjust portrait** dialog. The dialog dims the cut-off part and shows an
   **On the map** preview of the token. Click **Save** to keep the crop.
5. Open the **Token icon** swatch to pick an icon, or leave it on **Automatic**.

The demo hides the **Unassign** button on the Characters page.

## What the demo can't test

- Real Realtime (reconnects, latency, two real clients).
- Signed-in accounts, row-level security, and the `end_my_turn` and
  `set_my_conditions` RPCs (migration 0049). The demo applies player conditions
  in memory, so it can't show the server refusing a row that isn't yours.
- The account character library at `/characters`, including **Assign** and
  **Unassign**, and its sync over the `user_records` channel. The demo has no
  signed-in account to sync with.
- The installed-app Google sign-in flow.
- Real iPhone Safari. Open the PR preview URL on a phone for that.

The DM demo (Run Mode) and the player demo don't share state: Run Mode keeps its
combat in local storage, and the player demo has its own in-memory session.

## Extending the fake

Put new live behavior in `src/lib/demoLive.ts` and branch in the real function on
`isDemoCloud(campaignId)`, as `src/auth/liveCombat.ts` and `src/auth/liveScene.ts`
do. Don't fork the player components.
