-- T-249: dynamic lighting. Players' devices draw darkness and lights themselves, so the live
-- scene carries what they need for the areas the party has explored, and tokens carry their
-- light and senses.
--
-- Three nullable columns:
--   shared_scenes.lighting      {sceneId, walls, lights}. Walls are bare line pieces with no
--                               ids, clipped to explored squares. A secret door is one of them.
--   shared_scene_tokens.light   {brightFt, dimFt, color} a token carries.
--   shared_scene_tokens.vision  {darkvisionFt, ...} for party tokens only.
--
-- Additive and safe to re-run. Existing row policies already cover new columns (members read,
-- only the campaign owner writes) and Realtime already publishes both tables. The app on
-- `main` never reads or writes these columns.
-- Run this in the Supabase SQL Editor before the app code that uses it ships to `main`.

alter table public.shared_scenes
  add column if not exists lighting jsonb;
alter table public.shared_scene_tokens
  add column if not exists light jsonb,
  add column if not exists vision jsonb;

do $$
begin
  alter table public.shared_scenes
    add constraint shared_scenes_lighting_ok
    check (lighting is null or (jsonb_typeof(lighting) = 'object' and length(lighting::text) <= 400000));
exception when duplicate_object then null;
end $$;

do $$
begin
  alter table public.shared_scene_tokens
    add constraint shared_scene_tokens_light_ok
    check ((light is null or (jsonb_typeof(light) = 'object' and length(light::text) <= 1000))
       and (vision is null or (jsonb_typeof(vision) = 'object' and length(vision::text) <= 2000)));
exception when duplicate_object then null;
end $$;
