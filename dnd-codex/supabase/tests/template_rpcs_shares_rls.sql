-- Checks for migration 0055 (audit 2 N4: template RPCs; N5: shares sender). Safe to run
-- anywhere: everything happens in one transaction that ends in ROLLBACK, so nothing is kept.
-- Run it in the Supabase SQL Editor after applying 0055, or against the local stack:
--   docker exec -i supabase_db_dnd-codex psql -U postgres -v ON_ERROR_STOP=1 < supabase/tests/template_rpcs_shares_rls.sql
-- A failed check raises an exception with a message starting "FAIL:". If the
-- final notice reads "ALL TEMPLATE RPC AND SHARES CHECKS PASSED", everything held.
--
-- Cast: A owns campaigns 1 and 2. P was a player in both, placed template T1 in
-- campaign 1, and was then removed from campaign 1 (still a player in campaign 2).

begin;

insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data, created_at, updated_at)
values
  ('a0000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'rls-a@example.test', '{"full_name":"Alice GM"}', now(), now()),
  ('b0000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'rls-p@example.test', '{"full_name":"Pat Player"}', now(), now());

insert into public.campaigns (id, owner_id, name, join_code) values
  ('11111111-1111-1111-1111-111111111111', 'a0000000-0000-0000-0000-00000000000a', 'Camp One', 'RLSTEST1'),
  ('22222222-2222-2222-2222-222222222222', 'a0000000-0000-0000-0000-00000000000a', 'Camp Two', 'RLSTEST2');
insert into public.campaign_members (campaign_id, user_id, role) values
  ('11111111-1111-1111-1111-111111111111', 'a0000000-0000-0000-0000-00000000000a', 'dm'),
  ('22222222-2222-2222-2222-222222222222', 'a0000000-0000-0000-0000-00000000000a', 'dm'),
  ('11111111-1111-1111-1111-111111111111', 'b0000000-0000-0000-0000-00000000000b', 'player'),
  ('22222222-2222-2222-2222-222222222222', 'b0000000-0000-0000-0000-00000000000b', 'player');

-- Act as a signed-in user for the rest of the transaction (until the next call).
create or replace function pg_temp.act_as(u uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', u, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
end $$;
grant execute on function pg_temp.act_as(uuid) to public;

do $$
declare
  a  uuid := 'a0000000-0000-0000-0000-00000000000a';
  p  uuid := 'b0000000-0000-0000-0000-00000000000b';
  c1 uuid := '11111111-1111-1111-1111-111111111111';
  c2 uuid := '22222222-2222-2222-2222-222222222222';
  t1 uuid := 'c1000000-0000-0000-0000-0000000000c1';
  t2 uuid := 'c2000000-0000-0000-0000-0000000000c2';
  t3 uuid := 'c3000000-0000-0000-0000-0000000000c3';
  s1 uuid := '51000000-0000-0000-0000-000000000051';
  blocked boolean;
begin
  -- Setup as P: place T1 in camp 1 and T2 in camp 2.
  perform pg_temp.act_as(p);
  perform public.place_scene_template(c1, t1, 'circle', 1, 1, 20, null, '#fff', 'Fireball');
  perform public.place_scene_template(c2, t2, 'circle', 1, 1, 20, null, '#fff', 'Web');

  -- 1. A current member can still move their own template (normal app path).
  perform public.place_scene_template(c1, t1, 'circle', 5, 5, 20, null, '#fff', 'Fireball');
  reset role;
  if (select cell_col from public.shared_scene_templates where id = t1) <> 5 then
    raise exception 'FAIL: member P could not move own template T1';
  end if;

  -- A removes P from camp 1.
  delete from public.campaign_members where campaign_id = c1 and user_id = p;

  -- 2. N4: removed P can't move T1 by passing camp 2 (where P is still a member).
  perform pg_temp.act_as(p);
  perform public.place_scene_template(c2, t1, 'circle', 9, 9, 20, null, '#000', 'moved');
  reset role;
  if (select (cell_col, campaign_id) from public.shared_scene_templates where id = t1) is distinct from (5::real, c1) then
    raise exception 'FAIL: removed player P moved template T1 through camp 2';
  end if;

  -- 3. N4: removed P can't delete T1.
  perform pg_temp.act_as(p);
  begin
    perform public.remove_scene_template(t1);
    blocked := false;
  exception when raise_exception then
    blocked := true;
  end;
  reset role;
  if not blocked or not exists (select 1 from public.shared_scene_templates where id = t1) then
    raise exception 'FAIL: removed player P deleted template T1';
  end if;

  -- 4. P can still remove their own template in camp 2, where they're a member.
  perform pg_temp.act_as(p);
  perform public.remove_scene_template(t2);
  -- 5. And P can still place a new template in camp 2.
  perform public.place_scene_template(c2, t3, 'cone', 2, 2, 15, 0.5, '#fff', 'Cone');
  reset role;
  if exists (select 1 from public.shared_scene_templates where id = t2) then
    raise exception 'FAIL: member P could not remove own template T2';
  end if;
  if not exists (select 1 from public.shared_scene_templates where id = t3 and campaign_id = c2) then
    raise exception 'FAIL: member P could not place template T3';
  end if;

  -- 6. The DM (owner) can still clear P's leftover template in camp 1.
  perform pg_temp.act_as(a);
  perform public.remove_scene_template(t1);
  reset role;
  if exists (select 1 from public.shared_scene_templates where id = t1) then
    raise exception 'FAIL: owner A could not remove template T1';
  end if;

  -- 7. RPC grants: anon can't run either function.
  if has_function_privilege('anon', 'public.place_scene_template(uuid, uuid, text, real, real, real, real, text, text)', 'execute')
  or has_function_privilege('anon', 'public.remove_scene_template(uuid)', 'execute') then
    raise exception 'FAIL: anon can execute a template RPC';
  end if;

  -- N5 setup: A sends P a share in camp 2.
  perform pg_temp.act_as(a);
  insert into public.shares (id, campaign_id, from_user, to_user, title, payload)
  values (s1, c2, a, p, 'Quest', '{}'::jsonb);
  reset role;

  -- 8. N5: the recipient can't rewrite from_user.
  perform pg_temp.act_as(p);
  begin
    update public.shares set from_user = p where id = s1;
    blocked := false;
  exception when insufficient_privilege then
    blocked := true;
  end;
  reset role;
  if not blocked or (select from_user from public.shares where id = s1) <> a then
    raise exception 'FAIL: recipient P rewrote from_user';
  end if;

  -- 9. N5: the recipient can't move the share to another campaign.
  perform pg_temp.act_as(p);
  begin
    update public.shares set campaign_id = c1 where id = s1;
    blocked := false;
  exception when insufficient_privilege then
    blocked := true;
  end;
  reset role;
  if not blocked then raise exception 'FAIL: recipient P moved the share to camp 1'; end if;

  -- 10. The recipient can still mark the share consumed (the original purpose).
  perform pg_temp.act_as(p);
  update public.shares set consumed_at = now() where id = s1;
  reset role;
  if (select consumed_at from public.shares where id = s1) is null then
    raise exception 'FAIL: recipient P could not mark the share consumed';
  end if;

  raise notice 'ALL TEMPLATE RPC AND SHARES CHECKS PASSED';
end $$;

rollback;
