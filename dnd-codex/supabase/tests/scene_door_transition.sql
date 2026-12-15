-- Checks for migration 0056 (door transition columns on shared_scenes). Safe to run
-- anywhere: one transaction that ends in ROLLBACK, so nothing is kept.
-- Run it in the Supabase SQL Editor after applying 0056, or against the local stack:
--   docker exec -i supabase_db_dnd-codex psql -U postgres -v ON_ERROR_STOP=1 < supabase/tests/scene_door_transition.sql
-- A failed check raises an exception starting "FAIL:". If the final notice reads
-- "ALL SCENE DOOR TRANSITION CHECKS PASSED", everything held.
--
-- Cast: A owns campaign 1, P is a player in it, S is a stranger.

begin;

insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data, created_at, updated_at)
values
  ('a0000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'door-a@example.test', '{"full_name":"Alice GM"}', now(), now()),
  ('b0000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'door-p@example.test', '{"full_name":"Pat Player"}', now(), now()),
  ('d0000000-0000-0000-0000-00000000000d', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'door-s@example.test', '{"full_name":"Sam Stranger"}', now(), now());

insert into public.campaigns (id, owner_id, name, join_code) values
  ('11111111-1111-1111-1111-111111111111', 'a0000000-0000-0000-0000-00000000000a', 'Camp One', 'DOORTRAN');
insert into public.campaign_members (campaign_id, user_id, role) values
  ('11111111-1111-1111-1111-111111111111', 'a0000000-0000-0000-0000-00000000000a', 'dm'),
  ('11111111-1111-1111-1111-111111111111', 'b0000000-0000-0000-0000-00000000000b', 'player');

-- The DM shows the town, then opens the tavern door at column 4, row 7.
insert into public.shared_scenes (campaign_id, scene_id, name, width, height, grid)
values ('11111111-1111-1111-1111-111111111111', '21111111-1111-1111-1111-111111111111', 'Town', 1000, 800, '{}');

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
  -- 1. The owner records an enter transition.
  perform pg_temp.as_user('a0000000-0000-0000-0000-00000000000a');
  update public.shared_scenes
     set scene_id = '31111111-1111-1111-1111-111111111111', name = 'Tavern',
         transition = 'enter', transition_col = 4, transition_row = 7, transition_at = now()
   where campaign_id = '11111111-1111-1111-1111-111111111111';
  get diagnostics n = row_count;
  if n <> 1 then raise exception 'FAIL: the owner could not record an enter transition'; end if;

  -- 2. A value other than enter or leave is refused.
  begin
    update public.shared_scenes set transition = 'teleport'
     where campaign_id = '11111111-1111-1111-1111-111111111111';
    raise exception 'FAIL: an unknown transition was accepted';
  exception when check_violation then null;
  end;

  -- 3. A player reads the open map and its transition.
  perform pg_temp.as_user('b0000000-0000-0000-0000-00000000000b');
  select count(*) into n from public.shared_scenes
   where campaign_id = '11111111-1111-1111-1111-111111111111'
     and scene_id = '31111111-1111-1111-1111-111111111111'
     and transition = 'enter' and transition_col = 4 and transition_row = 7 and transition_at is not null;
  if n <> 1 then raise exception 'FAIL: a player cannot read the open map and transition'; end if;

  -- 4. A player cannot change the open map or the transition.
  update public.shared_scenes set scene_id = '21111111-1111-1111-1111-111111111111', transition = 'leave'
   where campaign_id = '11111111-1111-1111-1111-111111111111';
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'FAIL: a player changed the open map'; end if;

  -- 5. A stranger sees nothing.
  perform pg_temp.as_user('d0000000-0000-0000-0000-00000000000d');
  select count(*) into n from public.shared_scenes where campaign_id = '11111111-1111-1111-1111-111111111111';
  if n <> 0 then raise exception 'FAIL: a stranger can read the live scene'; end if;
end $$;

do $$ begin raise notice 'ALL SCENE DOOR TRANSITION CHECKS PASSED'; end $$;

rollback;
