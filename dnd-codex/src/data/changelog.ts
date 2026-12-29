// The site changelog / "What's New" — a hand-maintained, player-facing list of
// notable changes, newest first. Keep entries in plain language (this is read by
// players, not developers). When you ship something worth mentioning, add an
// entry at the TOP with today's date; the sidebar shows a "new" dot until each
// visitor opens the page (tracked per-browser in localStorage).

export type ChangeKind = 'new' | 'improved' | 'fixed'

export interface ChangelogEntry {
  /** Release date, YYYY-MM-DD. */
  date: string
  /** Short headline for the release. */
  title: string
  changes: { kind: ChangeKind; text: string }[]
}

export const CHANGELOG: ChangelogEntry[] = [
  {
    date: '2026-12-29',
    title: 'Better on phones, and voice for every table',
    changes: [
      { kind: 'new', text: "Any Game Master can add the voice bot to their own Discord server and link a campaign with a code, so the table sees who's in the voice channel." },
      { kind: 'improved', text: "On a phone, the menu, buttons and small text are bigger and easier to tap." },
      { kind: 'improved', text: "On a phone, the NPC, location, item and character editors show one field per line, and Items shows a card for each item." },
      { kind: 'improved', text: "The campaign Overview is tidier: one Run session button, one place to plan the next session and one list of recent work. Less-used settings are in the ⋯ menu." },
      { kind: 'improved', text: "Backups now include My characters, Daily Duel history and your Overview layout." },
      { kind: 'fixed', text: "On a phone, buttons that were cut off or squeezed on the World map, Items and encounter screens now fit." },
      { kind: 'fixed', text: "The voice list's \"who's speaking\" highlight works with Discord's newer voice encryption." },
    ],
  },
  {
    date: '2026-12-28',
    title: 'Drawing on battle maps',
    changes: [
      { kind: 'new', text: 'Game Masters can draw on a battle map, and players see it live. Use the pen, shapes, colors, eraser and undo. Fog hides what it covers.' },
      { kind: 'new', text: 'Campaign owners can make a new calendar link, for example after removing a player.' },
      { kind: 'improved', text: 'New invite codes are longer. Your current code keeps working until you make a new one.' },
      { kind: 'improved', text: "Monster search now covers the 322 free-rules (SRD) monsters only. Monsters you've already imported stay." },
      { kind: 'improved', text: 'The Credits page names the free rules the app uses, and the privacy page explains how visits are counted.' },
      { kind: 'improved', text: 'Campaign map pictures can be up to 20 MB, in JPG, PNG, WebP or GIF.' },
      { kind: 'fixed', text: "Signing out clears more of your account's data from the device." },
      { kind: 'fixed', text: 'Deleting a campaign also removes its stored map pictures.' },
    ],
  },
  {
    date: '2026-12-21',
    title: 'One menu, shared dice and multi-floor maps',
    changes: [
      { kind: 'new', text: 'One side menu everywhere. It has your campaigns, the places inside a campaign and your tools in one spot, and it collapses to a slim bar of icons.' },
      { kind: 'new', text: "Dice rolls are shared in a live session, so the table sees each roll. The Game Master's rolls are private until they turn Private rolls off." },
      { kind: 'new', text: 'Tap a skill, save or attack on a character sheet or monster stat block to roll it, with Advantage or Disadvantage when you want it.' },
      { kind: 'new', text: 'Battle maps can have several floors. Add a floor, switch between them, rename or reorder them, and move a token to another floor. Players follow the floor you show.' },
      { kind: 'new', text: 'A Dungeondraft file with several levels now imports every level as a floor in one step.' },
      { kind: 'new', text: "Game Masters can open a read-only sheet for each player's active character from the Players page. Notes and backstory stay private, and players are told their Game Master can see the sheet." },
      { kind: 'improved', text: 'In the Dice panel, tap dice to pick them, then tap Roll.' },
      { kind: 'improved', text: 'The Sessions list shows Upcoming and Past sessions separately.' },
      { kind: 'improved', text: "Scrollbars are thinner and fainter, and the menu's collapse button is always visible." },
      { kind: 'improved', text: 'Players now get only the walls and lights near what the party can see. Very large maps trim extra wall pieces and tell you when they do.' },
      { kind: 'fixed', text: 'Replacing or removing a battle map now clears its old walls, doors and lights.' },
      { kind: 'fixed', text: 'On a phone, the All sessions button returns to the list. Switch campaign no longer shows when you have no active campaigns.' },
    ],
  },
  {
    date: '2026-12-18',
    title: 'Battle maps with walls, doors and light',
    changes: [
      { kind: 'new', text: 'Game Masters can import a Dungeondraft map (.dd2vtt), with its walls, doors and lights already in place.' },
      { kind: 'new', text: 'A wall editor to draw and fix walls, doors, secret doors and windows.' },
      { kind: 'new', text: 'Doors open and close on the map, including animated Dungeondraft doors that swing. Lock or unlock one by right-clicking or holding it.' },
      { kind: 'new', text: 'Automatic fog: rooms appear as your party can see them, and closed doors keep their secrets.' },
      { kind: 'new', text: 'Real darkness and light. Place torches and lanterns, give tokens darkvision, and players see only what their characters can.' },
      { kind: 'new', text: 'Torches flicker, tokens glide and new areas fade in, with a switch to turn the effects off.' },
      { kind: 'new', text: 'The demo has a new map, The Thornwood Lodge, to try walls, doors and lights.' },
      { kind: 'improved', text: 'On world maps, you can drag to pan, turn Add pins on when you need it, and open a detailed map from its pin.' },
      { kind: 'improved', text: 'A detailed map has a small back arrow and its own name above the picture, so nothing covers the map.' },
      { kind: 'improved', text: 'Backups now include My maps and pinned campaigns.' },
      { kind: 'fixed', text: 'Your saved maps are hidden after you sign out.' },
      { kind: 'fixed', text: 'A second account on the same browser can\'t see the first account\'s data.' },
    ],
  },
  {
    date: '2026-12-16',
    title: 'Your own maps, and pinned campaigns',
    changes: [
      { kind: 'new', text: 'Game Masters can save battle maps in Tools > My maps without picking a campaign, then add one to any campaign later. When you\'re signed in, your saved maps follow you between devices.' },
      { kind: 'new', text: 'Pull up a saved map during a session with From My maps in Run mode. Players don\'t see it until you show it.' },
      { kind: 'new', text: 'Pin one campaign you run and one you play in, so they stay in the side menu.' },
      { kind: 'improved', text: 'In Add object, the door that links two maps is now called Map door and sits apart from the plain door.' },
      { kind: 'improved', text: 'Select a map door to see where it leads, and open that map from the pop-up.' },
      { kind: 'fixed', text: 'Changing battle maps now keeps you in full screen, and the side panel stays the way you left it.' },
    ],
  },
  {
    date: '2026-12-15',
    title: 'Credits on library maps',
    changes: [
      { kind: 'new', text: 'Maps in the battle map library can now show who made the art, such as "Map by 2-Minute Tabletop".' },
      { kind: 'improved', text: 'Maps from the site owner are now credited to Tavernbreaker Targ.' },
      { kind: 'improved', text: 'The calendar file you download is now named squonks-table.ics.' },
    ],
  },
  {
    date: '2026-12-15',
    title: 'Doors between battle maps',
    changes: [
      { kind: 'new', text: 'Game Masters can now add a door to a battle map and link it to another map, such as the inside of a tavern. A new door starts hidden from players until you reveal it.' },
      { kind: 'new', text: 'Open a door to zoom into its map, and press Leave to zoom back out. Players see the same zoom live, and the party moves through the door with you. Maps can go up to 8 doors deep.' },
      { kind: 'new', text: 'The demo now has a town map with a hidden door that leads to a tavern. Maps with doors also get a short "How doors work" note in the maps list.' },
    ],
  },
  {
    date: '2026-12-14',
    title: 'Manage your players, and a new World notes page',
    changes: [
      { kind: 'new', text: 'Game Masters can now remove a player from a campaign, from Invite players. The player keeps their own notes and characters.' },
      { kind: 'new', text: 'Game Masters can make a new invite code, so old invite links stop working. Current players stay.' },
      { kind: 'improved', text: 'World notes is now a board of cards, with search, tag filters and a page for writing each note.' },
      { kind: 'improved', text: 'World notes now says what it\'s for and gives you examples to start from, such as Gods, Factions and House rules.' },
      { kind: 'improved', text: 'Tags now look like labels, without the # symbol.' },
      { kind: 'fixed', text: 'On phones, the Invite players box no longer runs off the side of the screen.' },
    ],
  },
  {
    date: '2026-12-14',
    title: 'Your DM\'s links, and a cleaner top',
    changes: [
      { kind: 'new', text: 'Players now see the links your DM adds to a campaign, such as a D&D Beyond character sheet, in a "From your DM" row on the campaign page. The links are read-only.' },
      { kind: 'fixed', text: 'On iPad, the top of the app no longer looks blurry when it runs from the Home Screen, and the Squonk\'s Table title is fully visible.' },
      { kind: 'improved', text: 'The Squonk\'s Table logo now uses the same gem as the browser tab icon, and it\'s larger and clearer.' },
      { kind: 'improved', text: 'The home page no longer repeats the Squonk\'s Table title when the side menu already shows it.' },
    ],
  },
  {
    date: '2026-12-10',
    title: 'Steadier live sessions',
    changes: [
      { kind: 'fixed', text: 'A player\'s screen no longer crashes with "Something went wrong" during a live session, for example while the Game Master is gathering initiative.' },
      { kind: 'fixed', text: 'Reloading the page, or an app update, no longer ends a live session. Run mode shows "Checking live session…" for a moment, and players keep their place in the turn order.' },
      { kind: 'fixed', text: 'If you\'re signed out after being away for a while, your campaign page now says you\'re signed out and offers Sign in, instead of saying the campaign doesn\'t exist. Your campaigns stay on the device until you choose Sign out.' },
      { kind: 'fixed', text: 'Pings on the battle map now reach everyone in a live session: players see the Game Master\'s pings, the Game Master sees players\' pings, and players see each other\'s.' },
      { kind: 'new', text: 'When someone drags a token during a live session, everyone sees it move. Hidden tokens and moves into fog stay hidden from players.' },
      { kind: 'improved', text: 'On the battle map, a token\'s damage now shows inside the top of the token. When tokens stand close together, their names are shortened so they don\'t overlap. Tap or click a token to see its full name.' },
      { kind: 'new', text: 'The demo now has hidden enemies. On its battle map, a hidden goblin waits in a corner, and in the demo live session you can add hidden enemies to the turn order and reveal them with the eye button.' },
    ],
  },
  {
    date: '2026-12-09',
    title: 'Easier character sheets and a steadier menu',
    changes: [
      { kind: 'fixed', text: 'When you build a character sheet by hand, you can now type its level straight away. Once you add a class, the sheet adds up your class levels for you, and you can delete a level and type a new one without it jumping back to 1.' },
      { kind: 'fixed', text: 'On a character sheet, each ability\'s saving throw now fits inside its box instead of spilling over the edge.' },
      { kind: 'fixed', text: 'On phones, the menu no longer closes by itself if you open it while a page is still loading.' },
      { kind: 'fixed', text: 'On a phone held sideways, the turn strip now shows your full name when it\'s your turn.' },
    ],
  },
  {
    date: '2026-12-09',
    title: 'Smarter movement on the battle map',
    changes: [
      { kind: 'improved', text: 'The movement range on the battle map now goes around obstacles. Props the Game Master marks as blocking movement stop it, difficult terrain costs double, and enemies block the way. You can move through allies but can\'t end your move on them.' },
      { kind: 'improved', text: 'On a Game Master\'s campaign home page, Remove is now inside the Change cover menu, and the cover buttons are smaller, so they take up less room.' },
      { kind: 'fixed', text: 'Clicking New family on an NPC sheet now opens the Families tab.' },
    ],
  },
  {
    date: '2026-12-04',
    title: 'Tidier screens on phones',
    changes: [
      { kind: 'fixed', text: 'If you added the app to your iPhone home screen, the top bar now stays sharp under the status bar instead of looking blurred.' },
      { kind: 'fixed', text: 'On phones, the tabs on a player’s campaign page now stay on one line.' },
    ],
  },
  {
    date: '2026-12-02',
    title: 'Keeping your campaigns safe',
    changes: [
      { kind: 'new', text: 'The app now asks your browser to keep your campaigns in protected storage, so the browser is less likely to clear them to free up space. The Backup page shows whether protected storage is on, and lets you ask the browser again if it said no.' },
      { kind: 'new', text: 'If your campaigns are stored only in this browser, the app reminds you to save a backup when your last one is more than 14 days old. You can dismiss the reminder.' },
      { kind: 'improved', text: 'Links in campaigns, stat block references, and battle map credits now open only if they are web addresses. A link that isn\'t one is shown as blocked, and you can edit it to fix it.' },
    ],
  },
  {
    date: '2026-12-01',
    title: 'Welcome to Squonk’s Table',
    changes: [
      { kind: 'new', text: 'The app is now called Squonk’s Table. You see the new name in the browser tab, the page header, the emails we send, and the name of the installed app.' },
      { kind: 'improved', text: 'If you added the app to your home screen earlier, its icon can keep the old name until you remove it and add it again.' },
    ],
  },
  {
    date: '2026-12-01',
    title: 'More privacy for players',
    changes: [
      { kind: 'improved', text: 'When you sign in, you now see names and pictures only for the people who share a campaign with you. Other accounts stay private.' },
      { kind: 'improved', text: 'Notes and recaps that a Game Master shares are cleaned before they are shown, so a shared note can never run code on your device.' },
      { kind: 'fixed', text: 'If your sign-in provider has no name for you, you now appear as "Player" instead of your email address. You can change the name in Preferences, and any account that already showed an email now shows "Player".' },
    ],
  },
  {
    date: '2026-11-30',
    title: 'A new address, a new logo, and new icons',
    changes: [
      { kind: 'new', text: 'Squonk\'s Table now lives at app.squonkstable.com. If you open the old address, a notice asks you to back up your data first, because your browser keeps campaigns separately for each address. Open Backup, save a file, then restore it at the new address.' },
      { kind: 'new', text: 'A new hand-drawn logo and app icon, including the browser tab icon and the Home Screen icon on your phone.' },
      { kind: 'improved', text: 'New icons across the whole app, with a cleaner, more consistent look. Fantasy features such as conditions, tokens, and tools use fantasy artwork.' },
    ],
  },
  {
    date: '2026-11-28',
    title: 'A player notebook, a character library, and NPC tokens',
    changes: [
      { kind: 'new', text: 'Your notes are now a notebook, with sections and search. Type a line to capture it fast, and start it with @ for an NPC, # for a place, ! for loot, + for a quest lead, or ? for a question to ask the DM.' },
      { kind: 'new', text: 'The new Characters tab shows your characters, with portraits. Your account keeps a character library, and you can assign a character to any of your campaigns.' },
      { kind: 'new', text: 'The Prep card shows the upcoming session and the previous session separately.' },
      { kind: 'new', text: 'An NPC\'s image can now be its battle map token. A crop and move dialog shows a token preview and dims the part of the image that falls outside the token.' },
      { kind: 'new', text: 'Locations can have a cover banner image.' },
      { kind: 'new', text: 'Area-of-effect templates on the battle map can be moved, rotated, and removed one at a time.' },
      { kind: 'new', text: 'Players can set their own conditions on their tokens.' },
      { kind: 'new', text: 'Battle map controls show short text labels next to their icons.' },
      { kind: 'improved', text: 'Daily Duel results copy on more devices, and the result shows one line per round.' },
      { kind: 'improved', text: 'The notebook uses tabs with short labels.' },
      { kind: 'improved', text: 'Icons replace emojis across the DM and player screens.' },
      { kind: 'improved', text: 'The Join initiative button lights up when combat starts without you.' },
      { kind: 'improved', text: 'If you join combat late and your roll is the highest, you take the next turn.' },
      { kind: 'improved', text: 'The notes capture bar resets after each note you save.' },
      { kind: 'fixed', text: 'On an iPhone in landscape, the player session no longer shows leftover gaps or full-screen glitches.' },
      { kind: 'fixed', text: 'Blank "New" sheets are no longer saved or synced.' },
    ],
  },
  {
    date: '2026-11-27',
    title: 'A new player session, a live demo, and battle map polish',
    changes: [
      { kind: 'new', text: 'The player session has a new panel, docked beside the map, with Initiative, Me, Notes, and Handouts tabs. Pop it out into its own window, or move it where you like.' },
      { kind: 'new', text: 'A Your turn banner appears when it is your turn, and an End turn button passes play to the next person. A turn strip across the top shows the round and whose turn it is.' },
      { kind: 'new', text: 'The initiative panel now works like the DM\'s tracker. When a DM starts combat, a pop-up lets you join initiative with your own roll.' },
      { kind: 'new', text: 'Players get the same full-screen map as the DM, with the rail and the back button centered on the screen edge.' },
      { kind: 'new', text: 'Try the live demo: a pretend live session lets a player explore the new player view without a campaign. The DM side has Demo controls to move the fight along.' },
      { kind: 'new', text: 'Edit your notes in the side panel while a session runs, without leaving the map.' },
      { kind: 'improved', text: 'Battle map controls and panels are tidier. The dice roller lives in the panel, full screen is in the tool rail, and controls follow the map as you resize.' },
      { kind: 'improved', text: 'The join initiative pop-up stays inside the visible part of the map and draws on top of the turn strip, the rail, and Demo controls.' },
      { kind: 'improved', text: 'On a phone, Demo controls stay clear of the rail and the bars.' },
      { kind: 'fixed', text: 'Condition art now fits inside the token ring instead of spilling over its edge.' },
      { kind: 'fixed', text: 'On an iPhone in landscape, the player session respects the safe area, the turn strip stays in view, and the Session panel opens as a drawer.' },
      { kind: 'fixed', text: 'If a page fails to load, the app retries before it shows the error page.' },
    ],
  },
  {
    date: '2026-11-23',
    title: 'A redesigned battle map, detail maps, pings, and phone landscape',
    changes: [
      { kind: 'fixed', text: 'Map pings: when you right-drag on the map, you now see your own colored circle and trail, and every ping marker is a circle.' },
      { kind: 'new', text: 'The battle map has a new look: a slim top bar, a tool rail, and an inspector panel. Dock the inspector, float it, open it in its own window, or use it as a drawer.' },
      { kind: 'new', text: 'A turn strip shows the Round counter and a pulsing marker on whose turn it is.' },
      { kind: 'new', text: 'Monster groups roll one initiative and share hit points. Tokens now have types: Characters, NPCs, Enemies, and Props.' },
      { kind: 'new', text: 'A pin on the world map can open a detail map, such as a town, with a zoom. Select Close to return to the realm map. The DM chooses which pins have a detail map.' },
      { kind: 'new', text: 'Run Mode on desktop is now the battle map studio, with a tabbed panel (Combat, Notes, Handouts, Dice, and Scene), an initiative list, a session timer, and a dice bar.' },
      { kind: 'new', text: 'Players can see the initiative order, add their own character, and edit their own initiative. The DM can assign NPCs to players. Players see enemy initiative but not hit points, with optional Injured, Bloodied, and Death\'s door markers.' },
      { kind: 'new', text: 'Pings: right-click the battle map to ping a spot. Right-drag to show a colored circle with a trail to everyone. On a touch screen, use the Ping tool, or press P. Each person can turn pings off in Preferences.' },
      { kind: 'new', text: 'The inspector has a token card, a manual speed field, grid opacity, ambient light, and a movement range ring (press R). Players can hide their own range ring.' },
      { kind: 'new', text: 'Terrain and cover markers with prop sizes, and template presets, are now available on the battle map.' },
      { kind: 'new', text: 'On a phone in landscape, the battle map and player board fill the full width and respect the screen notch. They use full screen where your browser supports it, and one tabbed drawer holds the panels.' },
      { kind: 'new', text: 'You can add the app to your home screen to run it full screen.' },
      { kind: 'improved', text: 'The app header is slimmer on a phone in landscape, which leaves more room for your content.' },
      { kind: 'improved', text: 'World map pin labels now sit on a light chip, so they stay readable on light maps.' },
      { kind: 'improved', text: 'Undo and Redo (Ctrl or Cmd+Z) now cover deleting, adding, duplicating, moving, and resizing tokens.' },
      { kind: 'fixed', text: 'Deleting a token on the battle map now also removes it from combat.' },
      { kind: 'fixed', text: 'Deleting one monster from a group of two no longer crashes the battle map.' },
    ],
  },
  {
    date: '2026-11-23',
    title: 'Edit mode: drag, resize, and a Counts card',
    changes: [
      { kind: 'new', text: 'In Edit layout on the campaign home, drag a card to move it, and drag its right edge to make it narrower or wider. It snaps to the grid, and Escape cancels a drag.' },
      { kind: 'new', text: 'A new Counts card shows how many sessions, NPCs, locations and more your campaign has. It starts hidden, so add it from the tray in Edit layout.' },
      { kind: 'new', text: 'Preferences has a new Campaign home section with a button to reset your layout. You can undo the reset right after.' },
    ],
  },
  {
    date: '2026-11-20',
    title: 'A new campaign home, edit mode, and a battle map library',
    changes: [
      { kind: 'new', text: 'The sidebar now lists every page of your campaign under Prep, Run, World, and Reference, with counts. The groups open and close with a short animation, and the group holding the page you are on opens by itself.' },
      { kind: 'new', text: 'The campaign home is rebuilt as cards. Your World overview sits right under the title, followed by the next session and four summary cards: Prep, Run, World & Lore, and Reference. They show your last session recap, your latest battle map with token avatars, NPC portraits, a world map preview, and your newest items.' },
      { kind: 'new', text: 'A prep checklist and a recently edited list now sit on the campaign home, so you can see what still needs doing before the next session.' },
      { kind: 'new', text: 'Use Edit layout on the campaign home to move cards, make them wider or narrower, hide them, and add them back. Your layout is saved to your account and follows you to your other devices. On a phone you can reorder and hide cards.' },
      { kind: 'new', text: 'A shared battle map library. Browse maps shared with everyone under Tools, or with Browse library on the battle map page, and add one to your campaign in one click. Its grid comes already set. The library is not available in the demo.' },
      { kind: 'improved', text: 'Links and Voice now share one card with two sections that collapse on their own. A collapsed card shrinks to just its title, and cards in the same row match in height.' },
      { kind: 'improved', text: 'Archive and delete for a campaign now live behind a Campaign settings button on the title card.' },
      { kind: 'fixed', text: 'The campaign home no longer crashes now and then when you refresh it in Safari.' },
      { kind: 'fixed', text: 'Daily Duel history and your generator tables now sync to your account. A bug had been stopping them from syncing, along with anything queued behind them.' },
    ],
  },
  {
    date: '2026-11-16',
    title: 'Daily Duel: a roomier layout',
    changes: [
      { kind: 'improved', text: 'On a wide screen, the Daily Duel now shows your opponent’s next move and the battle log in a column on the right, so the fighters and all your moves fit on screen without scrolling.' },
      { kind: 'improved', text: 'The battle log can be collapsed with one click, and the game remembers your choice.' },
      { kind: 'fixed', text: 'The screen no longer jumps down to the battle log every time it updates.' },
    ],
  },
  {
    date: '2026-11-16',
    title: 'Daily Duel: a bigger, livelier fight',
    changes: [
      { kind: 'new', text: 'Tap the d20 to roll every attack yourself. Each kind of die has its own shape (triangle, square, diamond, kite, pentagon, hexagon), and a hit rolls its damage dice where you can see them add up.' },
      { kind: 'new', text: 'Your opponent now shows its next attack, and your chance of being hit, before you choose your move.' },
      { kind: 'new', text: 'Two new moves: Dodge makes the next attack roll twice and keep the worse roll, and the first hit it lands deals half damage. Power Attack trades accuracy for extra damage on every swing, so it shines against soft targets and struggles against heavy armor.' },
      { kind: 'new', text: 'Every hero has a signature move you can use once per duel, such as Action Surge, Rage, Divine Smite, Shield, or Preserve Life. Pick the right moment to spend it.' },
      { kind: 'new', text: 'Each day brings a twist that bends the fight for everyone, such as Troll’s Blood, Blessed, or Plated Foe. It appears above the arena and in your shared result.' },
      { kind: 'improved', text: 'Slashes, smashes, arrows, and sweeping blows now play out on the board, with floating damage numbers, a trailing health bar, a flash on critical hits, and confetti for a win. If you turn on reduced motion in your device settings, the effects are skipped.' },
      { kind: 'improved', text: 'Fighters are now icon tokens that match the battle map. Opponents and heroes were also re-balanced for the new moves.' },
    ],
  },
  {
    date: '2026-11-16',
    title: 'Daily Duel: the twist follows yesterday’s results',
    changes: [
      { kind: 'new', text: 'When yesterday’s duels were much easier or harder than intended, the next twist now leans the other way to even things out. Results are counted anonymously, with no account or name attached, and the game works the same if you are offline.' },
    ],
  },
  {
    date: '2026-11-16',
    title: 'Token icons on the battle map',
    changes: [
      { kind: 'new', text: 'Battle-map tokens now show a picture icon instead of initials: a goblin head for a goblin, a beer stein for an innkeeper, a dragon for a dragon. The icon is picked from the name, role, race, or creature type, and tokens with no match get a generic pawn.' },
      { kind: 'new', text: 'Pick your own icon for any NPC from the new Token icon picker on the NPC sheet, or for a single token in the token editor. A portrait you upload still takes priority.' },
      { kind: 'improved', text: 'The quick-add objects (horse, boat, wagon, crate, chest, door, campfire, rock, tree, trap, flag, remains) now use icons instead of emoji. An emoji you type yourself still shows as typed.' },
      { kind: 'new', text: 'A new Credits page, linked at the bottom of the sidebar, thanks the artists behind the icons (from game-icons.net).' },
    ],
  },
  {
    date: '2026-11-04',
    title: 'Daily Duel: an easier-to-read battle log',
    changes: [
      { kind: 'improved', text: 'The Daily Duel battle log is now grouped by round. Each attack shows who swung, whether it hit or missed, the d20 roll against Armor Class, the damage, and how many hit points the target has left, with your attacks and your opponent’s in different colors.' },
    ],
  },
  {
    date: '2026-11-04',
    title: 'Daily Duel: a much bigger cast',
    changes: [
      { kind: 'new', text: 'Daily Duel now has 20 heroes and 40 opponents, from kobold champions and dire wolves to wyverns and fallen knights, so duels stay fresh for months.' },
    ],
  },
  {
    date: '2026-11-04',
    title: 'Daily Duel battle history',
    changes: [
      { kind: 'new', text: 'Daily Duel now keeps a battle history: every duel you finish, with the matchup, the result, and your roll-by-roll grid, plus your wins and win streak. Sign in and your history follows you across your devices.' },
    ],
  },
  {
    date: '2026-11-04',
    title: 'Daily Duel gets harder as the week goes on',
    changes: [
      { kind: 'improved', text: 'Daily Duel now has three difficulties. Early in the week your opponent is easy to beat, and by the weekend it has stronger attacks and more hit points. Each turn it picks one attack from the ones it knows at that difficulty.' },
      { kind: 'improved', text: 'Duels now run turn by turn until one fighter reaches 0 HP, with no draws. Attacks hit when the d20 roll plus the attack bonus meets or beats the target’s Armor Class.' },
    ],
  },
  {
    date: '2026-11-04',
    title: 'Daily Duel',
    changes: [
      { kind: 'new', text: 'Daily Duel is a quick one-on-one fight that’s the same for everyone each day. Pick your attacks, the Codex rolls the dice, and your opponent strikes back. You get one try a day, and it resets at midnight UTC.' },
      { kind: 'new', text: 'When your duel ends, copy your result as a colorful grid, along with a link. A friend who opens the link plays the same duel and sees if they can beat your score.' },
    ],
  },
  {
    date: '2026-11-02',
    title: 'The phone menu gets out of your way',
    changes: [
      { kind: 'fixed', text: 'On a phone, the menu now closes whenever you tap a link in it, including a link to the page you’re already on, so it no longer covers the page.' },
    ],
  },
  {
    date: '2026-11-02',
    title: 'Easier sign-in on phones',
    changes: [
      { kind: 'improved', text: 'On a phone, a Sign in button now sits in the top bar whenever you’re signed out, so you no longer have to open the menu to find it.' },
      { kind: 'fixed', text: 'The Sign in window no longer gets cut off at the edge of the phone menu, and the menu now scrolls only up and down instead of drifting sideways.' },
      { kind: 'fixed', text: 'If signing in took too long to check your account, the Sign in option could stay hidden. It now always appears.' },
    ],
  },
  {
    date: '2026-11-02',
    title: 'Smoother pop-ups',
    changes: [
      { kind: 'improved', text: 'Pop-up windows and side panels now slide and fade in and out instead of appearing all at once. If you prefer less motion, your system’s reduced-motion setting turns the movement off.' },
    ],
  },
  {
    date: '2026-11-02',
    title: 'Invite links no longer trap you',
    changes: [
      { kind: 'fixed', text: 'Pressing Cancel on a campaign invite now takes you back home instead of reopening the invite, and you can browse other pages without being sent back to it.' },
    ],
  },
  {
    date: '2026-10-27',
    title: 'Voice, right in your session',
    changes: [
      { kind: 'new', text: 'Link your campaign’s Discord voice channel, then jump into voice with one click from the session page.' },
      { kind: 'new', text: 'During a game, see a live roster of who’s in voice — with a glow around whoever’s talking and muted/deafened badges — in both Run mode and the player view. If you record with Craig, a Recording badge appears automatically.' },
    ],
  },
  {
    date: '2026-10-26',
    title: 'Group your NPCs — and a clearer map',
    changes: [
      { kind: 'new', text: 'Families: group NPCs into families, give each a color, and watch them cluster together (and share that color) on the Thought Map.' },
      { kind: 'new', text: 'Race groups: organize your world’s races under Codex → Races. An NPC’s race is now a pick-or-type box that suggests your groups’ races, and a world-map pin can point at a race group.' },
      { kind: 'improved', text: 'When two people or places have several connections, the Thought Map now fans them out into separate labeled arcs instead of stacking them into one line.' },
    ],
  },
  {
    date: '2026-10-26',
    title: 'Invite players with a link',
    changes: [
      { kind: 'new', text: 'Share a campaign with a single invite link — players open it, sign in, and confirm to join. No more reading out a code.' },
      { kind: 'new', text: 'See who has joined your campaign, and when, right from the invite panel.' },
      { kind: 'improved', text: 'Set your display name in Preferences — it’s how you show up to the rest of your group.' },
      { kind: 'fixed', text: 'Safari: fixed a “Something went wrong” that could appear right after an update, plus a couple of collapsed-sidebar and scrolling glitches.' },
    ],
  },
  {
    date: '2026-10-23',
    title: 'Monsters, colors & backlinks',
    changes: [
      { kind: 'new', text: 'Monster stat blocks: search the SRD and all of Open5e and import a full stat block in a click, add a spellcasting section, and keep DM-only reference links — or paste one in from elsewhere.' },
      { kind: 'new', text: 'Pick any accent color you like, not just the presets, under Preferences → Appearance.' },
      { kind: 'new', text: '“Linked from”: every NPC, location, item, note and session now shows everywhere it’s mentioned, so you can hop straight to what references it.' },
    ],
  },
  {
    date: '2026-10-15',
    title: 'More room to run the table',
    changes: [
      { kind: 'improved', text: 'Collapse the sidebar for a wider workspace — hover the left edge to peek, click to bring it back. Your choice is remembered.' },
      { kind: 'new', text: 'Battle-map tokens can show condition art: a character’s most important condition appears as cover art on the token instead of just a pip.' },
      { kind: 'new', text: 'Reusable templates for NPCs, locations and sessions, so you can start a new one from a ready-made starting point.' },
    ],
  },
  {
    date: '2026-10-13',
    title: 'Take it for a spin',
    changes: [
      { kind: 'new', text: 'Try the live demo from the home page — explore a fully built example campaign (world, maps, battle map and handouts) without signing up. Nothing you do in the demo touches real data.' },
      { kind: 'improved', text: 'Your generators and templates now follow your account across devices.' },
    ],
  },
  {
    date: '2026-10-12',
    title: 'Codex on your phone',
    changes: [
      { kind: 'improved', text: 'Squonk\'s Table now works on phones and tablets. The sidebar tucks away behind a menu button in the top bar, and pages reflow to fit a small screen — campaign lists, notes and editors show one at a time with a “back” button instead of being squeezed side by side.' },
      { kind: 'new', text: 'Maps are touch-friendly: pinch to zoom on the world map and battle map, drag to pan, and move pins and tokens with a finger. There are also +/- and “Fit” buttons if you’d rather tap.' },
    ],
  },
  {
    date: '2026-10-12',
    title: 'A proper home page',
    changes: [
      { kind: 'new', text: 'A new home page greets you when you open Squonk\'s Table — your campaigns at a glance (with their next session and a few quick stats), your soonest game with its date, and quick links to your tools. New here? You get a friendly welcome that shows off everything the app can do.' },
      { kind: 'improved', text: 'The sidebar is tidier: your campaigns now tuck into collapsible lists, with a Home button up top to get back to the overview anytime.' },
    ],
  },
  {
    date: '2026-10-09',
    title: 'Make it yours — and never miss a session',
    changes: [
      { kind: 'new', text: 'Themes: pick a Light or Dark look and an accent color under Preferences → Appearance. Your choice follows you across devices.' },
      { kind: 'new', text: 'Session reminders: get a nudge before a game — in the app and by email — a day before, an hour before, or right at start time. Choose which ones (and how) in Preferences.' },
    ],
  },
  {
    date: '2026-10-08',
    title: 'Scheduling, RSVPs & reminders',
    changes: [
      { kind: 'new', text: 'Session scheduling — DMs set the next session date and time; everyone sees a live “next session” indicator and can RSVP Going, Maybe, or Can’t.' },
      { kind: 'new', text: 'Add the campaign’s sessions to your own calendar (Google / Apple / Outlook) with a subscribe link that auto-updates when the date changes.' },
      { kind: 'new', text: 'Can’t make the date? Suggest another day right on the calendar, and the DM can float backup days for the group to weigh in on.' },
      { kind: 'new', text: 'A notification bell in the sidebar keeps you posted on session plans and RSVPs.' },
    ],
  },
  {
    date: '2026-09-30',
    title: 'See what’s on the way',
    changes: [
      { kind: 'new', text: 'A new “Roadmap” page in the sidebar shows the fixes and features being worked on, with a progress bar for each one from Planned through to Released.' },
      { kind: 'improved', text: '“Report a bug” is now “Report something”: tell us whether it’s an issue, an enhancement to something that exists, or a brand-new feature.' },
    ],
  },
  {
    date: '2026-09-29',
    title: 'Battle maps',
    changes: [
      { kind: 'new', text: 'DMs get a new “Battle Map” tab: upload a map, line the grid up with it (or use a blank grid), and drag tokens around. Tokens snap to squares, and big creatures take up 2×2 or more.' },
      { kind: 'new', text: 'Drop an NPC onto the map as a token with its portrait, and double-click it to see its stat block.' },
      { kind: 'new', text: 'Battle maps in live sessions: when the DM starts a session they can put a map on the table, and players see it live in their session’s Tabletop. The DM can hand a token to a player to move, and each player picks the color their tokens wear. Ending the session takes the map down.' },
      { kind: 'new', text: 'Run mode can switch its center pane to the battle map, and full screen keeps your session notes beside the map.' },
      { kind: 'new', text: 'Align the grid by boxing a few squares: it snaps to the grid lines drawn on your map so the grid lines up edge to edge. Resize tokens by dragging their corner, and go full screen for more room.' },
    ],
  },
  {
    date: '2026-09-29',
    title: 'A place to see what’s new',
    changes: [
      { kind: 'new', text: 'This page! A running list of what’s been added and fixed. Find it any time under “What’s New” in the sidebar.' },
    ],
  },
  {
    date: '2026-09-28',
    title: 'Import your character from D&D Beyond',
    changes: [
      { kind: 'new', text: 'Your “My Character” page can now import a public D&D Beyond character by pasting its link — abilities, saves, skills, HP, speed, senses, currency, proficiencies, languages, and inventory all come across.' },
      { kind: 'new', text: 'Attacks, spells, and features & traits import too: weapon attacks show computed to-hit and damage, spells group by level, and class/racial features list with a short description.' },
      { kind: 'new', text: 'Your character’s backstory comes in as well, dropped into the “Backstory & notes” box (only when it’s empty, so it never overwrites what you’ve written).' },
      { kind: 'new', text: 'Prefer building by hand? “My Character” is a full structured sheet with a stat-block view and an edit mode either way.' },
      { kind: 'new', text: 'Run mode: a focused, at-the-table DM screen that pulls together what’s in play, your session notes, combat, and dice on one screen.' },
    ],
  },
  {
    date: '2026-09-25',
    title: 'Shared loot & easier number fields',
    changes: [
      { kind: 'new', text: 'Party loot & gold tracker — the whole table shares one purse and loot list, and everyone sees changes live. Mark who claimed each item.' },
      { kind: 'improved', text: 'Number boxes (HP, initiative, quantities) now have visible up/down arrows and adjust when you scroll over them, like on D&D Beyond.' },
    ],
  },
  {
    date: '2026-09-24',
    title: 'Recaps, combat, and bug reports',
    changes: [
      { kind: 'new', text: '“Story So Far” — a recap timeline on your player home that stitches together the DM’s shared recaps and your own journal entries.' },
      { kind: 'new', text: 'Combat & initiative tracker in the Tools menu — roll initiative, track HP and conditions, and run a saved encounter straight into it.' },
      { kind: 'new', text: 'Report a bug right from the sidebar — it reaches the maintainer and shows up in a triage view, screenshots and all.' },
      { kind: 'new', text: 'Shareable portraits: give NPCs and locations a picture that shows on the card and in the player gallery.' },
    ],
  },
  {
    date: '2026-09-22',
    title: 'Live sharing to players',
    changes: [
      { kind: 'new', text: 'DMs can reveal NPCs, locations, and notes to players, who see them folded into their own sections — with a filter to tell yours from shared, and secrets stay redacted.' },
      { kind: 'new', text: 'A Preferences panel to reset your sharing defaults and prompts.' },
    ],
  },
  {
    date: '2026-09-01',
    title: 'Encounter builder',
    changes: [
      { kind: 'new', text: 'Build encounters with a searchable SRD monster list and 2024 XP-budget difficulty, then save them to a campaign — and later run them into the combat tracker.' },
    ],
  },
]

/** The newest entry's date — used to decide whether to show the "new" dot. */
export const LATEST_CHANGELOG_DATE = CHANGELOG[0]?.date ?? ''
