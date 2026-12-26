-- T-268: drawing on the battle map. The Game Master draws lines and shapes; players see them
-- on the live map.
--
-- One nullable column:
--   shared_scenes.drawings   a list of {id, shape, pts, color, width}, in grid cells. Under fog,
--                            drawings that lie wholly on covered squares are never written.
--
-- Additive and safe to re-run. Existing row policies already cover new columns (members read,
-- only the campaign owner writes) and Realtime already publishes the table. The app on
-- `main` never reads or writes this column.
-- Run this in the Supabase SQL Editor before the app code that uses it ships to `main`.

alter table public.shared_scenes
  add column if not exists drawings jsonb;

do $$
begin
  alter table public.shared_scenes
    add constraint shared_scenes_drawings_ok
    check (drawings is null or (jsonb_typeof(drawings) = 'array' and length(drawings::text) <= 400000));
exception when duplicate_object then null;
end $$;
