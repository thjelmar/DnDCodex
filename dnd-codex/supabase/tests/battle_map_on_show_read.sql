-- Access checks for migration 0063 (which battle map a player can read). Safe to run anywhere:
-- one transaction that ends in ROLLBACK, so nothing is kept.
-- Run it in the Supabase SQL Editor after applying 0063, or against the local stack:
--   docker exec -i supabase_db_dnd-codex psql -U postgres -v ON_ERROR_STOP=1 < supabase/tests/battle_map_on_show_read.sql
-- A failed check raises an exception starting "FAIL:". If the last result reads
-- "ALL BATTLE MAP READ CHECKS PASSED", everything held.
--
-- Cast: A owns campaign 1, P is a player in it and owns campaign 2, S is a stranger.

begin;

insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data, created_at, updated_at)
values
  ('a0000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'map-a@example.test', '{"full_name":"Alice GM"}', now(), now()),
  ('b0000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'map-p@example.test', '{"full_name":"Pat Player"}', now(), now()),
  ('d0000000-0000-0000-0000-00000000000d', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'map-s@example.test', '{"full_name":"Sam Stranger"}', now(), now());

insert into public.campaigns (id, owner_id, name, join_code) values
  ('11111111-1111-1111-1111-111111111111', 'a0000000-0000-0000-0000-00000000000a', 'Camp One', 'MAPSHW01'),
  ('22222222-2222-2222-2222-222222222222', 'b0000000-0000-0000-0000-00000000000b', 'Camp Two', 'MAPSHW02');
insert into public.campaign_members (campaign_id, user_id, role) values
  ('11111111-1111-1111-1111-111111111111', 'a0000000-0000-0000-0000-00000000000a', 'dm'),
  ('11111111-1111-1111-1111-111111111111', 'b0000000-0000-0000-0000-00000000000b', 'player'),
  ('22222222-2222-2222-2222-222222222222', 'b0000000-0000-0000-0000-00000000000b', 'dm');

insert into storage.objects (bucket_id, name) values
  ('battlemaps', '11111111-1111-1111-1111-111111111111/31111111-1111-1111-1111-111111111111.webp'),
  ('battlemaps', '11111111-1111-1111-1111-111111111111/32222222-2222-2222-2222-222222222222.webp');
insert into public.shared_scene_maps (id, campaign_id, data_url) values
  ('31111111-1111-1111-1111-111111111111', '11111111-1111-1111-1111-111111111111', 'data:,first'),
  ('32222222-2222-2222-2222-222222222222', '11111111-1111-1111-1111-111111111111', 'data:,second');

create function pg_temp.as_user(uid uuid) returns void language plpgsql as $$
begin
  reset role;
  perform set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
  set local role authenticated;
end $$;
grant execute on function pg_temp.as_user(uuid) to public;

-- What the current user can read of campaign 1's maps, as "files | old-table rows".
create function pg_temp.visible() returns text language sql as $$
  select coalesce((select string_agg(left(split_part(name, '/', 2), 2), ',' order by name)
                     from storage.objects
                    where bucket_id = 'battlemaps' and name like '11111111-1111-1111-1111-111111111111/%'), '-')
         || ' | ' ||
         coalesce((select string_agg(left(id::text, 2), ',' order by id)
                     from public.shared_scene_maps
                    where campaign_id = '11111111-1111-1111-1111-111111111111'), '-');
$$;
grant execute on function pg_temp.visible() to public;

do $$
declare
  a uuid := 'a0000000-0000-0000-0000-00000000000a';
  p uuid := 'b0000000-0000-0000-0000-00000000000b';
  s uuid := 'd0000000-0000-0000-0000-00000000000d';
  camp uuid := '11111111-1111-1111-1111-111111111111';
  n int;
begin
  -- 1. Nothing on show: the owner reads both maps, a player reads none.
  perform pg_temp.as_user(a);
  if pg_temp.visible() <> '31,32 | 31,32' then raise exception 'FAIL: the owner cannot read every map (%)', pg_temp.visible(); end if;
  perform pg_temp.as_user(p);
  if pg_temp.visible() <> '- | -' then raise exception 'FAIL: a player reads maps with nothing on show (%)', pg_temp.visible(); end if;

  -- 2. The owner can still add and replace a map that isn't on show.
  perform pg_temp.as_user(a);
  insert into storage.objects (bucket_id, name) values ('battlemaps', camp || '/33333333-3333-3333-3333-333333333333.webp');
  update storage.objects set metadata = '{}' where bucket_id = 'battlemaps' and name = camp || '/33333333-3333-3333-3333-333333333333.webp';
  get diagnostics n = row_count;
  if n <> 1 then raise exception 'FAIL: the owner cannot replace a map'; end if;

  -- 3. First map on show: the player reads that one only.
  insert into public.shared_scenes (campaign_id, scene_id, name, width, height, grid, map_image_id, map_path)
  values (camp, '21111111-1111-1111-1111-111111111111', 'Ground floor', 1000, 800, '{}',
          '31111111-1111-1111-1111-111111111111', camp || '/31111111-1111-1111-1111-111111111111.webp');
  perform pg_temp.as_user(p);
  if pg_temp.visible() <> '31 | 31' then raise exception 'FAIL: the player should read the first map only (%)', pg_temp.visible(); end if;

  -- 4. Switching floors or going through a door: the player now reads the new one only.
  perform pg_temp.as_user(a);
  update public.shared_scenes
     set map_image_id = '32222222-2222-2222-2222-222222222222',
         map_path = camp || '/32222222-2222-2222-2222-222222222222.webp'
   where campaign_id = camp;
  perform pg_temp.as_user(p);
  if pg_temp.visible() <> '32 | 32' then raise exception 'FAIL: the player should read the second map only (%)', pg_temp.visible(); end if;

  -- 5. A stranger reads nothing.
  perform pg_temp.as_user(s);
  if pg_temp.visible() <> '- | -' then raise exception 'FAIL: a stranger reads maps (%)', pg_temp.visible(); end if;

  -- 6. A player's own campaign can't be used to open another campaign's map.
  perform pg_temp.as_user(p);
  insert into public.shared_scenes (campaign_id, scene_id, name, width, height, grid, map_image_id, map_path)
  values ('22222222-2222-2222-2222-222222222222', '22222222-1111-1111-1111-111111111111', 'Other', 1000, 800, '{}',
          '31111111-1111-1111-1111-111111111111', camp || '/31111111-1111-1111-1111-111111111111.webp');
  if pg_temp.visible() <> '32 | 32' then raise exception 'FAIL: another campaign opened a map (%)', pg_temp.visible(); end if;

  -- 7. Map taken down: the player reads none again, the owner still reads all.
  perform pg_temp.as_user(a);
  delete from public.shared_scenes where campaign_id = camp;
  if pg_temp.visible() <> '31,32,33 | 31,32' then raise exception 'FAIL: the owner lost access (%)', pg_temp.visible(); end if;
  perform pg_temp.as_user(p);
  if pg_temp.visible() <> '- | -' then raise exception 'FAIL: the player still reads a map that was taken down (%)', pg_temp.visible(); end if;

  reset role;
end $$;

rollback;

select 'ALL BATTLE MAP READ CHECKS PASSED' as result;
