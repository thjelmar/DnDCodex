-- T-253: players see animated door art. The live scene row carries the doors' small pictures,
-- their place on the map and whether each is open, so players see doors open and close live.
--
-- shared_scenes already holds the ONE map the DM shows to players. One new column:
--   doors   a JSON list of {id, a, b, open, anim}. Null = no animated doors.
--
-- The app never sends secret doors, locked flags, walls or lights here (see liveDoorsOf).
-- The row's own limits keep it small: at most 300,000 characters of door data, which is
-- about 30 times what the sample map needs (4 doors are about 10 KB).
--
-- Additive and safe to re-run: one nullable column and a size check. Existing policies already
-- cover it (members read, only the campaign owner writes) and Realtime already publishes the
-- table, so a player sees a door move live. The app on `main` never reads or writes the column.
-- Run this in the Supabase SQL Editor before the app code that uses it ships.

alter table public.shared_scenes
  add column if not exists doors jsonb;

do $$
begin
  alter table public.shared_scenes
    add constraint shared_scenes_doors_ok
    check (doors is null or (jsonb_typeof(doors) = 'array' and length(doors::text) <= 400000));
exception when duplicate_object then null;
end $$;
