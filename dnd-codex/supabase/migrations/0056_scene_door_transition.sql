-- T-219 (nested battle maps 3/6): the live scene row says which map the DM just
-- opened through a door, so players can follow it.
--
-- shared_scenes already holds the ONE map the DM shows to players (scene_id). When the
-- DM opens a door's map (or leaves it), the app swaps scene_id to that map and also
-- records how it got there:
--   transition      'enter' (through a door) or 'leave' (back out), null for a plain show
--   transition_col  the door's grid column, where the zoom starts (null = map centre)
--   transition_row  the door's grid row
--   transition_at   when the DM made the move. A player who joins later sees the
--                   same row, and uses this time to tell a fresh move from an old one.
--
-- Additive and safe to re-run: four nullable columns, no new policy, no function.
-- Existing policies already cover them (members read, only the campaign owner writes)
-- and Realtime already publishes the table, so a player sees the change live.
-- The app on `main` never reads or writes these columns, so it keeps working.
-- Privacy: hidden doors and a door's link are never stored here. Tokens a player may
-- not see are never uploaded (see playerVisibleTokens), and the row holds only the
-- door's position, not which map it leads to.
-- Run this in the Supabase SQL Editor before the app code that uses it ships.

alter table public.shared_scenes
  add column if not exists transition text,
  add column if not exists transition_col integer,
  add column if not exists transition_row integer,
  add column if not exists transition_at timestamptz;

do $$
begin
  alter table public.shared_scenes
    add constraint shared_scenes_transition_check check (transition in ('enter', 'leave'));
exception when duplicate_object then null;
end $$;

-- Rollback (run in the SQL Editor to undo):
--   alter table public.shared_scenes drop constraint if exists shared_scenes_transition_check;
--   alter table public.shared_scenes drop column if exists transition, drop column if exists transition_col,
--     drop column if exists transition_row, drop column if exists transition_at;
