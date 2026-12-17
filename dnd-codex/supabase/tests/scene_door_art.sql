-- Checks for migration 0059 (doors column on shared_scenes). Safe to run anywhere: one
-- transaction that ends in ROLLBACK, so nothing is kept.
-- Run it in the Supabase SQL Editor after applying 0059, or against the local stack:
--   docker exec -i supabase_db_dnd-codex psql -U postgres -v ON_ERROR_STOP=1 < supabase/tests/scene_door_art.sql
-- A failed check raises an exception starting "FAIL:". If the final notice reads
-- "ALL SCENE DOOR ART CHECKS PASSED", everything held.
--
-- Cast: A owns campaign 1, P is a player in it, S is a stranger.

begin;

insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data, created_at, updated_at)
values
  ('a0000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'art-a@example.test', '{"full_name":"Alice GM"}', now(), now()),
  ('b0000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'art-p@example.test', '{"full_name":"Pat Player"}', now(), now()),
  ('d0000000-0000-0000-0000-00000000000d', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'art-s@example.test', '{"full_name":"Sam Stranger"}', now(), now());

insert into public.campaigns (id, owner_id, name, join_code) values
  ('11111111-1111-1111-1111-111111111111', 'a0000000-0000-0000-0000-00000000000a', 'Camp One', 'DOORART1');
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
declare n int; d jsonb;
begin
  -- 1. The column starts empty.
  select doors into d from public.shared_scenes where campaign_id = '11111111-1111-1111-1111-111111111111';
  if d is not null then raise exception 'FAIL: doors should start null'; end if;

  -- 2. The owner stores a door list.
  perform pg_temp.as_user('a0000000-0000-0000-0000-00000000000a');
  update public.shared_scenes
     set doors = '[{"id":"d1","a":[2,1],"b":[4,1],"open":false,"anim":{"img":"data:image/png;base64,AAAA"}}]'::jsonb
   where campaign_id = '11111111-1111-1111-1111-111111111111';
  get diagnostics n = row_count;
  if n <> 1 then raise exception 'FAIL: the owner could not store doors'; end if;

  -- 3. Something that is not a list is refused.
  begin
    update public.shared_scenes set doors = '{"id":"d1"}'::jsonb
     where campaign_id = '11111111-1111-1111-1111-111111111111';
    raise exception 'FAIL: a non-list doors value was accepted';
  exception when check_violation then null;
  end;

  -- 4. Too much data is refused.
  begin
    update public.shared_scenes set doors = to_jsonb(array[repeat('x', 450000)])
     where campaign_id = '11111111-1111-1111-1111-111111111111';
    raise exception 'FAIL: an oversized doors value was accepted';
  exception when check_violation then null;
  end;

  -- 5. A player in the campaign reads the doors.
  perform pg_temp.as_user('b0000000-0000-0000-0000-00000000000b');
  select count(*) into n from public.shared_scenes
   where campaign_id = '11111111-1111-1111-1111-111111111111' and doors is not null;
  if n <> 1 then raise exception 'FAIL: the player could not read the doors'; end if;

  -- 6. A player can't change them.
  update public.shared_scenes set doors = null where campaign_id = '11111111-1111-1111-1111-111111111111';
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'FAIL: a player changed the doors'; end if;

  -- 7. A stranger sees nothing.
  perform pg_temp.as_user('d0000000-0000-0000-0000-00000000000d');
  select count(*) into n from public.shared_scenes where campaign_id = '11111111-1111-1111-1111-111111111111';
  if n <> 0 then raise exception 'FAIL: a stranger read the scene'; end if;

  reset role;
  raise notice 'ALL SCENE DOOR ART CHECKS PASSED';
end $$;

rollback;
