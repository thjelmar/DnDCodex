-- Checks for migration 0062 (the drawings column). Safe to run anywhere: one transaction that
-- ends in ROLLBACK, so nothing is kept.
-- Run it in the Supabase SQL Editor after applying 0062, or against the local stack:
--   docker exec -i supabase_db_dnd-codex psql -U postgres -v ON_ERROR_STOP=1 < supabase/tests/scene_drawings.sql
-- A failed check raises an exception starting "FAIL:". If the final notice reads
-- "ALL SCENE DRAWING CHECKS PASSED", everything held.
--
-- Cast: A owns campaign 1, P is a player in it, S is a stranger.

begin;

insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data, created_at, updated_at)
values
  ('a0000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'draw-a@example.test', '{"full_name":"Alice GM"}', now(), now()),
  ('b0000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'draw-p@example.test', '{"full_name":"Pat Player"}', now(), now()),
  ('d0000000-0000-0000-0000-00000000000d', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'draw-s@example.test', '{"full_name":"Sam Stranger"}', now(), now());

insert into public.campaigns (id, owner_id, name, join_code) values
  ('11111111-1111-1111-1111-111111111111', 'a0000000-0000-0000-0000-00000000000a', 'Camp One', 'DRAWIN01');
insert into public.campaign_members (campaign_id, user_id, role) values
  ('11111111-1111-1111-1111-111111111111', 'a0000000-0000-0000-0000-00000000000a', 'dm'),
  ('11111111-1111-1111-1111-111111111111', 'b0000000-0000-0000-0000-00000000000b', 'player');

insert into public.shared_scenes (campaign_id, scene_id, name, width, height, grid)
values ('11111111-1111-1111-1111-111111111111', '21111111-1111-1111-1111-111111111111', 'Dungeon', 1000, 800, '{}');

create function pg_temp.as_user(uid uuid) returns void language plpgsql as $$
begin
  reset role;
  perform set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
  set local role authenticated;
end $$;
grant execute on function pg_temp.as_user(uuid) to public;

do $$
declare n int;
begin
  -- 1. The column starts empty.
  select count(*) into n from public.shared_scenes where campaign_id = '11111111-1111-1111-1111-111111111111' and drawings is null;
  if n <> 1 then raise exception 'FAIL: drawings should start null'; end if;

  -- 2. The owner stores drawings.
  perform pg_temp.as_user('a0000000-0000-0000-0000-00000000000a');
  update public.shared_scenes
     set drawings = '[{"id":"d1","shape":"line","pts":[[0,0],[3,0]],"color":"#ef4444","width":0.07}]'::jsonb
   where campaign_id = '11111111-1111-1111-1111-111111111111';
  get diagnostics n = row_count;
  if n <> 1 then raise exception 'FAIL: the owner could not store drawings'; end if;

  -- 3. Wrong shapes and oversized values are refused.
  begin
    update public.shared_scenes set drawings = '{}'::jsonb where campaign_id = '11111111-1111-1111-1111-111111111111';
    raise exception 'FAIL: a non-list drawings value was accepted';
  exception when check_violation then null;
  end;
  begin
    update public.shared_scenes set drawings = jsonb_build_array(repeat('x', 450000))
     where campaign_id = '11111111-1111-1111-1111-111111111111';
    raise exception 'FAIL: an oversized drawings value was accepted';
  exception when check_violation then null;
  end;

  -- 4. A player reads them but can't change them.
  perform pg_temp.as_user('b0000000-0000-0000-0000-00000000000b');
  select count(*) into n from public.shared_scenes where campaign_id = '11111111-1111-1111-1111-111111111111' and drawings is not null;
  if n <> 1 then raise exception 'FAIL: the player could not read the drawings'; end if;
  update public.shared_scenes set drawings = null where campaign_id = '11111111-1111-1111-1111-111111111111';
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'FAIL: a player changed the drawings'; end if;

  -- 5. A stranger sees nothing.
  perform pg_temp.as_user('d0000000-0000-0000-0000-00000000000d');
  select count(*) into n from public.shared_scenes where campaign_id = '11111111-1111-1111-1111-111111111111';
  if n <> 0 then raise exception 'FAIL: a stranger read the scene'; end if;

  reset role;
  raise notice 'ALL SCENE DRAWING CHECKS PASSED';
end $$;

rollback;
