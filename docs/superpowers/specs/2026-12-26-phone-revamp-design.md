# Phone revamp: design

Status: approved by the owner on 2026-12-26. Planned for v1.5 and v1.6.
Tickets: T-285 (stage 1), T-286 (2), T-287 (3), T-288 (4), T-289 (5).

Audit and mockups (private page):
https://claude.ai/artifact/7TeWMSd2T6WcMawfaMezdW

## Why

The owner wants Squonk's Table to be easier to use on a phone, with larger
buttons in the side menu. The audit at 375 x 812 found most targets at 29 to
38 px, text down to 10 px, number arrows at 17 x 20 px, a crushed NPC editor and
a clipped Items table.

## Goals

- Every tap target on a phone is at least 44 x 44 px.
- No text on a phone is smaller than 12 px.
- Players at the table and the GM running a session benefit first.

## Not doing

- No bottom bar for moving around the app, and no new app layout. Only the
  battle map tools move to a bottom bar (stage 3).
- No new features on the phone battle map. Its buttons get rearranged (stage 3).
  New map features go to computer and tablet first.
- No change on a computer or a full-size tablet.

## Approaches

1. **Same layout, bigger and tidier (chosen by the owner).** Lower cost, nothing
   to relearn.
2. A bottom button bar for phones. Faster to reach, but much more work and two
   layouts to keep.
3. Fix screen by screen with no shared rules. Small first step, but sizes drift.

## Rules for every stage

- "Phone" means the existing query:
  `(max-width: 820px), (pointer: coarse) and (max-height: 500px)`.
- Check 320, 375 and 393 px wide, and a phone held sideways.
- Add a browser test that measures the sizes the stage changes.
- The owner checks each stage on an iPhone.
- PR #348 (drawing on the battle map) is merged, so work can start.

## Stage 1 (v1.5): side menu and top bar

- Remove the Search bar from the side menu on phones only. The top bar's search
  button is always there. A computer has no top bar, so its menu keeps Search.
- Menu rows 48 px with 16 px text. The bottom tools have 13 px labels.
- Top icons get names under them. Up to four fit in one row. Signed in there can
  be five or six (notifications, and Tickets for the owner), so use three per
  row then.
- Top bar buttons, including Sign in, are 44 px tall.
- Sign in and Search never overlap or leave the screen. Measured: with 44 px
  buttons at 320 px wide, Search is pushed off the right edge. When the bar is
  too narrow, hide the app name and keep the logo, which still goes Home.
- The menu may scroll on short phones or with two pinned campaigns.

## Stage 2 (v1.5): buttons and small text

Player screens and Run mode first.

- Buttons, tabs, filter pills, color dots and check boxes reach 44 px.
- Number up and down arrows become large minus and plus buttons
  (`NumberField.tsx`).
- Text smaller than 12 px grows to 12 px, including battle map tool labels. If a
  label doesn't fit the tool column, keep the column width and report it.
- Battle map fixes: the Add token, Add object and More menus stay on screen and
  scroll; the **Done** button stays inside the Edit walls box; hints don't cover
  the zoom buttons or each other.
- Search pop-up: no keyboard hints on a touch screen.

## Stage 3 (v1.6): battle map buttons

Game Master board on a phone, including Run mode. The player view keeps its
layout.

- Tools move from the left column to a bottom bar: Select, Measure, Fog, Areas,
  Draw, Add. **Add** holds tokens and objects. The map gains the 52 px column.
- Range and Full screen move to **More**. Range stays on by default.
- Tool options open just above the bar. Zoom controls hide while they're open.
- On touch, remove the zoom + and - buttons. Keep Fit and Ping.
- Edit and Preview become one eye button, so the map name has more room.
- Hide the World Map and Battle Map tabs while a map is open. **More** links to
  the World map.
- Run mode: Notes and In play move to the top bar or **More**. Mock up first.
- Sideways: keep a side column with the same six buttons. Mock up first.

## Stage 4 (v1.6): less clutter above each page

- Campaign name and **Run session** share one line.
- Tabs and filter pills take less height, so content starts higher.
- Mock up first and get the owner's pick.

## Stage 5 (v1.6): crowded screens

- NPC editor: one field per line.
- Items: a card for each item. Attunement shows on the item's own page.
- World map: collapse the long instructions and say "tap" on a phone.
- Check the location editor and encounter builder the same way.

## Left to the builder

Exact spacing, the width at which the app name hides, and how to share the size
rules in `styles.css`.

## Not checked

Signed-in screens and real iPhone Safari weren't audited. Sideways was checked
on the battle map only. The token details card on the board wasn't captured.

T-124 still lists the battle map editor and session prep notes. They stay in
T-124.
