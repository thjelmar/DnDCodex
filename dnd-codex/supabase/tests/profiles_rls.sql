-- RLS checks for migration 0051 (profiles scoped read). Safe to run anywhere:
-- everything happens in one transaction that ends in ROLLBACK, so nothing is kept.
-- Run it in the Supabase SQL Editor after applying 0051, or against the local stack:
--   docker exec -i supabase_db_dnd-codex psql -U postgres -v ON_ERROR_STOP=1 < supabase/tests/profiles_rls.sql
-- A failed check raises an exception with a message starting "FAIL:". If the
-- final notice reads "ALL PROFILES RLS CHECKS PASSED", everything held.
--
-- Cast: A and B share campaign 1 (A owns it). C is a member of B's campaign 2
-- only. D shares nothing with anyone. E signs up with no provider name.

begin;

-- Fixtures (as the postgres role; the auth.users trigger creates the profiles).
insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data, created_at, updated_at)
values
  ('a0000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'rls-a@example.test', '{"full_name":"Alice GM"}', now(), now()),
  ('b0000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'rls-b@example.test', '{"full_name":"Bob Player"}', now(), now()),
  ('c0000000-0000-0000-0000-00000000000c', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'rls-c@example.test', '{"name":"Cara Player"}', now(), now()),
  ('d0000000-0000-0000-0000-00000000000d', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'rls-d@example.test', '{"full_name":"Dan Loner"}', now(), now()),
  ('e0000000-0000-0000-0000-00000000000e', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'rls-e@example.test', '{}', now(), now());

insert into public.campaigns (id, owner_id, name, join_code) values
  ('11111111-1111-1111-1111-111111111111', 'a0000000-0000-0000-0000-00000000000a', 'Camp One', 'RLSTEST1'),
  ('22222222-2222-2222-2222-222222222222', 'b0000000-0000-0000-0000-00000000000b', 'Camp Two', 'RLSTEST2');
insert into public.campaign_members (campaign_id, user_id, role) values
  ('11111111-1111-1111-1111-111111111111', 'a0000000-0000-0000-0000-00000000000a', 'dm'),
  ('11111111-1111-1111-1111-111111111111', 'b0000000-0000-0000-0000-00000000000b', 'player'),
  ('22222222-2222-2222-2222-222222222222', 'b0000000-0000-0000-0000-00000000000b', 'dm'),
  ('22222222-2222-2222-2222-222222222222', 'c0000000-0000-0000-0000-00000000000c', 'player');

-- Helper: act as a user (JWT claims + authenticated role), count visible profiles.
create or replace function pg_temp.visible(as_user uuid, ids uuid[])
returns uuid[] language plpgsql as $$
declare r uuid[];
begin
  perform set_config('request.jwt.claims', json_build_object('sub', as_user, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select coalesce(array_agg(id order by id), '{}') into r from public.profiles where id = any(ids);
  reset role;
  return r;
end $$;
grant execute on function pg_temp.visible(uuid, uuid[]) to public;

do $$
declare
  a uuid := 'a0000000-0000-0000-0000-00000000000a';
  b uuid := 'b0000000-0000-0000-0000-00000000000b';
  c uuid := 'c0000000-0000-0000-0000-00000000000c';
  d uuid := 'd0000000-0000-0000-0000-00000000000d';
  e uuid := 'e0000000-0000-0000-0000-00000000000e';
  everyone uuid[] := array[a, b, c, d, e];
  seen uuid[];
  n text;
  gm text;
begin
  -- 1. A user with no shared campaign sees only their own row.
  seen := pg_temp.visible(d, everyone);
  if seen <> array[d] then raise exception 'FAIL: D (no campaign) saw %', seen; end if;

  -- 2. Users in the same campaign read each other; a stranger stays hidden.
  --    A (owner of camp 1) sees A and B (member), not C, D, E.
  seen := pg_temp.visible(a, everyone);
  if seen <> (select array_agg(x order by x) from unnest(array[a, b]) x) then raise exception 'FAIL: A saw %', seen; end if;

  -- 3. B is in camp 1 (A owns it) and owns camp 2 (C is a member): sees A, B, C.
  seen := pg_temp.visible(b, everyone);
  if seen <> (select array_agg(x order by x) from unnest(array[a, b, c]) x) then raise exception 'FAIL: B saw %', seen; end if;

  -- 4. C (member of B's camp 2) sees B (owner) and self, not A.
  seen := pg_temp.visible(c, everyone);
  if seen <> (select array_agg(x order by x) from unnest(array[b, c]) x) then raise exception 'FAIL: C saw %', seen; end if;

  -- 5. A cannot read all profiles through a bare select either.
  perform set_config('request.jwt.claims', json_build_object('sub', d, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select count(*) into strict n from public.profiles where id in (a, b, c, e);
  reset role;
  if n::int <> 0 then raise exception 'FAIL: D read % foreign profiles', n; end if;

  -- 6. Write policy unchanged: D cannot edit A's profile, can edit own.
  perform set_config('request.jwt.claims', json_build_object('sub', d, 'role', 'authenticated')::text, true);
  set local role authenticated;
  update public.profiles set display_name = 'hacked' where id = a;
  get diagnostics n = row_count;
  if n::int <> 0 then raise exception 'FAIL: D updated A profile'; end if;
  update public.profiles set display_name = 'Dan Renamed' where id = d;
  get diagnostics n = row_count;
  reset role;
  if n::int <> 1 then raise exception 'FAIL: D could not update own profile'; end if;

  -- 7. preview_campaign (security definer) still returns the GM name to a non-member.
  perform set_config('request.jwt.claims', json_build_object('sub', d, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select dm_name into gm from public.preview_campaign('rlstest1');
  reset role;
  if gm is distinct from 'Alice GM' then raise exception 'FAIL: preview_campaign returned %', gm; end if;

  -- 8. Embedded join used by the app (members -> profiles) still works for a member.
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select count(*) into strict n
  from public.campaign_members m join public.profiles p on p.id = m.user_id
  where m.campaign_id = '11111111-1111-1111-1111-111111111111';
  reset role;
  if n::int <> 2 then raise exception 'FAIL: member list join returned % rows', n; end if;

  -- 9. Signup with no provider name gets 'Player', never the email.
  select display_name into gm from public.profiles where id = e;
  if gm is distinct from 'Player' then raise exception 'FAIL: E display_name = %', gm; end if;
  if exists (select 1 from public.profiles where id in (a, b, c, d, e) and (display_name like '%@%' or avatar_url like '%@%')) then
    raise exception 'FAIL: an email landed in a profile';
  end if;

  -- 10. anon cannot execute the new helpers, authenticated can.
  if has_function_privilege('anon', 'public.shares_campaign_with_me(uuid)', 'execute')
     or has_function_privilege('anon', 'public.is_member_me(uuid)', 'execute')
     or has_function_privilege('anon', 'public.is_owner_me(uuid)', 'execute') then
    raise exception 'FAIL: anon can execute a new helper';
  end if;
  if not has_function_privilege('authenticated', 'public.shares_campaign_with_me(uuid)', 'execute') then
    raise exception 'FAIL: authenticated cannot execute shares_campaign_with_me';
  end if;

  -- 11. The *_me wrappers follow the caller, not a chosen id.
  perform set_config('request.jwt.claims', json_build_object('sub', c, 'role', 'authenticated')::text, true);
  set local role authenticated;
  if public.is_member_me('11111111-1111-1111-1111-111111111111') then raise exception 'FAIL: C is_member_me camp 1'; end if;
  if not public.is_member_me('22222222-2222-2222-2222-222222222222') then raise exception 'FAIL: C not is_member_me camp 2'; end if;
  if public.is_owner_me('22222222-2222-2222-2222-222222222222') then raise exception 'FAIL: C is_owner_me camp 2'; end if;
  reset role;

  raise notice 'ALL PROFILES RLS CHECKS PASSED';
end $$;

-- Cleanup-migration check: re-running the 0051 update turns email-like names into 'Player'.
update public.profiles set display_name = 'rls-d@example.test' where id = 'd0000000-0000-0000-0000-00000000000d';
update public.profiles p set display_name = 'Player'
  where p.id = 'd0000000-0000-0000-0000-00000000000d'
    and (p.display_name ~ '^[^[:space:]@]+@[^[:space:]@]+$'
         or lower(p.display_name) = (select lower(u.email) from auth.users u where u.id = p.id));
do $$ begin
  if (select display_name from public.profiles where id = 'd0000000-0000-0000-0000-00000000000d') <> 'Player'
  then raise exception 'FAIL: email display_name was not cleaned'; end if;
  raise notice 'CLEANUP UPDATE CHECK PASSED';
end $$;

rollback;
