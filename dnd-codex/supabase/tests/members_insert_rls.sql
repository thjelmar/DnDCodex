-- RLS checks for migration 0052 (campaign_members inserts: own row only). Safe to run
-- anywhere: everything happens in one transaction that ends in ROLLBACK, so nothing is kept.
-- Run it in the Supabase SQL Editor after applying 0052, or against the local stack:
--   docker exec -i supabase_db_dnd-codex psql -U postgres -v ON_ERROR_STOP=1 < supabase/tests/members_insert_rls.sql
-- A failed check raises an exception with a message starting "FAIL:". If the
-- final notice reads "ALL MEMBERS INSERT RLS CHECKS PASSED", everything held.
--
-- Cast: A owns campaign 1 (already a member) and campaign 3 (no member rows yet).
-- D is a stranger who knows campaign 1's join code.

begin;

insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data, created_at, updated_at)
values
  ('a0000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'rls-a@example.test', '{"full_name":"Alice GM"}', now(), now()),
  ('d0000000-0000-0000-0000-00000000000d', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'rls-d@example.test', '{"full_name":"Dan Stranger"}', now(), now());

insert into public.campaigns (id, owner_id, name, join_code) values
  ('11111111-1111-1111-1111-111111111111', 'a0000000-0000-0000-0000-00000000000a', 'Camp One', 'RLSTEST1'),
  ('33333333-3333-3333-3333-333333333333', 'a0000000-0000-0000-0000-00000000000a', 'Camp Three', 'RLSTEST3');
insert into public.campaign_members (campaign_id, user_id, role) values
  ('11111111-1111-1111-1111-111111111111', 'a0000000-0000-0000-0000-00000000000a', 'dm');

-- Helper: try an insert as a user (JWT claims + authenticated role). True if it went in,
-- false if RLS refused it.
create or replace function pg_temp.try_insert(as_user uuid, cid uuid, uid uuid, r text)
returns boolean language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', as_user, 'role', 'authenticated')::text, true);
  set local role authenticated;
  begin
    insert into public.campaign_members (campaign_id, user_id, role) values (cid, uid, r);
  exception when insufficient_privilege then
    reset role;
    return false;
  end;
  reset role;
  return true;
end $$;
grant execute on function pg_temp.try_insert(uuid, uuid, uuid, text) to public;

do $$
declare
  a uuid := 'a0000000-0000-0000-0000-00000000000a';
  d uuid := 'd0000000-0000-0000-0000-00000000000d';
  c1 uuid := '11111111-1111-1111-1111-111111111111';
  c3 uuid := '33333333-3333-3333-3333-333333333333';
  joined uuid;
begin
  -- 1. The old wide policy is gone and the new one is in place.
  if exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'campaign_members'
             and policyname = 'members insert by owner') then
    raise exception 'FAIL: old policy "members insert by owner" still exists';
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'campaign_members'
                 and policyname = 'members insert own row by owner') then
    raise exception 'FAIL: policy "members insert own row by owner" is missing';
  end if;

  -- 2. An owner can't add another user to their campaign.
  if pg_temp.try_insert(a, c1, d, 'player') then raise exception 'FAIL: owner A added D to camp 1'; end if;

  -- 3. An owner can insert their own GM row (what the app upserts on register and sync).
  if not pg_temp.try_insert(a, c3, a, 'dm') then raise exception 'FAIL: owner A could not add own row to camp 3'; end if;

  -- 4. A non-owner can't insert themselves directly, even with the right campaign id.
  if pg_temp.try_insert(d, c1, d, 'player') then raise exception 'FAIL: stranger D inserted self into camp 1'; end if;

  -- 5. A non-owner can't insert a row for the owner either.
  if pg_temp.try_insert(d, c3, a, 'dm') then raise exception 'FAIL: stranger D inserted a row for A'; end if;

  -- 6. join_campaign (security definer) still adds the caller as a player.
  perform set_config('request.jwt.claims', json_build_object('sub', d, 'role', 'authenticated')::text, true);
  set local role authenticated;
  joined := public.join_campaign('rlstest1');
  reset role;
  if joined is distinct from c1 then raise exception 'FAIL: join_campaign returned %', joined; end if;
  if not exists (select 1 from public.campaign_members where campaign_id = c1 and user_id = d and role = 'player') then
    raise exception 'FAIL: join_campaign did not add D as a player';
  end if;

  -- 7. Existing rows are untouched: camp 1 has A (dm) and D (player, from step 6).
  if (select count(*) from public.campaign_members where campaign_id = c1) <> 2 then
    raise exception 'FAIL: camp 1 member count changed unexpectedly';
  end if;

  raise notice 'ALL MEMBERS INSERT RLS CHECKS PASSED';
end $$;

rollback;
