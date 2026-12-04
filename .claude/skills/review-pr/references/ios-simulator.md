# iOS Simulator check (Mac Hub only)

The owner uses the app on iPhone Safari. Chromium and WebKit e2e can pass while
real Safari differs: keyboard and visual viewport, safe areas, touch drag and
pinch, landscape. Past misses: the notes screen jump, the landscape strip over
the rail, the crop pinch.

## Steps

1. `attach` first (device `Inspect iPhone` or the session's iPhone 17). It
   boots the simulator; don't boot it another way. If boot is slow, wait with
   `xcrun simctl bootstatus`.
2. `open_url` the preview's hash address in Safari.
3. Check the changed behavior in portrait, then `rotate` and check landscape
   if layout changed.
4. Tap by device points from the screenshot (landscape: screenshot px x 0.437).
   Use `touch2_path` for a two-finger pinch, but treat it as approximate.

## What the simulator can't show

Report these as unchecked: the real keyboard, a real two-finger pinch,
signed-in flows, a live push notification, and Home Screen (standalone) mode.
The simulator's Add to Home Screen sheet hangs blank, so the owner checks
standalone behavior on their real iPhone.

## When it isn't available

On the PC, over Remote Control, or with no Xcode runtime: say so, and ask the
owner before merging a touch-heavy change. The owner can check on their
iPhone instead.
