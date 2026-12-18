-- Checks for migration 0060 (lighting columns). Safe to run anywhere: one transaction that
-- ends in ROLLBACK, so nothing is kept.
-- Run it in the Supabase SQL Editor after applying 0060, or against the local stack:
--   docker exec -i supabase_db_dnd-codex psql -U postgres -v ON_ERROR_STOP=1 < supabase/tests/scene_lighting.sql
-- A failed check raises an exception starting "FAIL:". If the final notice reads
-- "ALL SCENE LIGHTING CHECKS PASSED", everything held.
--
-- Cast: A owns campaign 1, P is a player in it, S is a stranger.

begin;

insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data, created_at, updated_at)
values
  ('a0000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'lit-a@example.test', '{"full_name":"Alice GM"}', now(), now()),
  ('b0000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'lit-p@example.test', '{"full_name":"Pat Player"}', now(), now()),
  ('d0000000-0000-0000-0000-00000000000d', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'lit-s@example.test', '{"full_name":"Sam Stranger"}', now(), now());

insert into public.campaigns (id, owner_id, name, join_code) values
  ('11111111-1111-1111-1111-111111111111', 'a0000000-0000-0000-0000-00000000000a', 'Camp One', 'LIGHTS01');
insert into public.campaign_members (campaign_id, user_id, role) values
  ('11111111-1111-1111-1111-111111111111', 'a0000000-0000-0000-0000-00000000000a', 'dm'),
  ('11111111-1111-1111-1111-111111111111', 'b0000000-0000-0000-0000-00000000000b', 'player');

insert into public.shared_scenes (campaign_id, scene_id, name, width, height, grid)
values ('11111111-1111-1111-1111-111111111111', '21111111-1111-1111-1111-111111111111', 'Dungeon', 1000, 800, '{}');
insert into public.shared_scene_tokens (id, campaign_id, label)
values ('31111111-1111-1111-1111-111111111111', '11111111-1111-1111-1111-111111111111', 'Vara');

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
  -- 1. The columns start empty.
  select count(*) into n from public.shared_scenes where campaign_id = '11111111-1111-1111-1111-111111111111' and lighting is null;
  if n <> 1 then raise exception 'FAIL: lighting should start null'; end if;
  select count(*) into n from public.shared_scene_tokens where id = '31111111-1111-1111-1111-111111111111' and light is null and vision is null;
  if n <> 1 then raise exception 'FAIL: token light and vision should start null'; end if;

  -- 2. The owner stores them.
  perform pg_temp.as_user('a0000000-0000-0000-0000-00000000000a');
  update public.shared_scenes
     set lighting = '{"sceneId":"21111111-1111-1111-1111-111111111111","walls":[[0,0,5,0]],"lights":[]}'::jsonb
   where campaign_id = '11111111-1111-1111-1111-111111111111';
  get diagnostics n = row_count;
  if n <> 1 then raise exception 'FAIL: the owner could not store lighting'; end if;
  update public.shared_scene_tokens set light = '{"brightFt":20,"dimFt":40}'::jsonb, vision = '{"darkvisionFt":60}'::jsonb
   where id = '31111111-1111-1111-1111-111111111111';
  get diagnostics n = row_count;
  if n <> 1 then raise exception 'FAIL: the owner could not store a token light'; end if;

  -- 3. Wrong shapes and oversized values are refused.
  begin
    update public.shared_scenes set lighting = '[]'::jsonb where campaign_id = '11111111-1111-1111-1111-111111111111';
    raise exception 'FAIL: a non-object lighting value was accepted';
  exception when check_violation then null;
  end;
  begin
    update public.shared_scenes set lighting = jsonb_build_object('x', repeat('x', 450000))
     where campaign_id = '11111111-1111-1111-1111-111111111111';
    raise exception 'FAIL: an oversized lighting value was accepted';
  exception when check_violation then null;
  end;
  begin
    update public.shared_scene_tokens set vision = jsonb_build_object('x', repeat('x', 3000))
     where id = '31111111-1111-1111-1111-111111111111';
    raise exception 'FAIL: an oversized vision value was accepted';
  exception when check_violation then null;
  end;

  -- 4. A player reads them but can't change them.
  perform pg_temp.as_user('b0000000-0000-0000-0000-00000000000b');
  select count(*) into n from public.shared_scenes where campaign_id = '11111111-1111-1111-1111-111111111111' and lighting is not null;
  if n <> 1 then raise exception 'FAIL: the player could not read the lighting'; end if;
  select count(*) into n from public.shared_scene_tokens where id = '31111111-1111-1111-1111-111111111111' and light is not null;
  if n <> 1 then raise exception 'FAIL: the player could not read the token light'; end if;
  update public.shared_scenes set lighting = null where campaign_id = '11111111-1111-1111-1111-111111111111';
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'FAIL: a player changed the lighting'; end if;
  update public.shared_scene_tokens set vision = null where id = '31111111-1111-1111-1111-111111111111';
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'FAIL: a player changed a token''s senses'; end if;

  -- 5. A stranger sees nothing.
  perform pg_temp.as_user('d0000000-0000-0000-0000-00000000000d');
  select count(*) into n from public.shared_scenes where campaign_id = '11111111-1111-1111-1111-111111111111';
  if n <> 0 then raise exception 'FAIL: a stranger read the scene'; end if;

  reset role;
  raise notice 'ALL SCENE LIGHTING CHECKS PASSED';
end $$;

rollback;
