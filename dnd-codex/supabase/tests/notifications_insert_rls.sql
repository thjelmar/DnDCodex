-- RLS checks for migration 0053 (notifications inserts limited by type). Safe to run
-- anywhere: everything happens in one transaction that ends in ROLLBACK, so nothing is kept.
-- Run it in the Supabase SQL Editor after applying 0053, or against the local stack:
--   docker exec -i supabase_db_dnd-codex psql -U postgres -v ON_ERROR_STOP=1 < supabase/tests/notifications_insert_rls.sql
-- A failed check raises an exception with a message starting "FAIL:". If the
-- final notice reads "ALL NOTIFICATIONS INSERT RLS CHECKS PASSED", everything held.
--
-- Cast: A owns campaign 1 (GM). P is a player in campaign 1. D is a stranger.

begin;

insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data, created_at, updated_at)
values
  ('a0000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'rls-a@example.test', '{"full_name":"Alice GM"}', now(), now()),
  ('b0000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'rls-p@example.test', '{"full_name":"Pat Player"}', now(), now()),
  ('d0000000-0000-0000-0000-00000000000d', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'rls-d@example.test', '{"full_name":"Dan Stranger"}', now(), now());

insert into public.campaigns (id, owner_id, name, join_code) values
  ('11111111-1111-1111-1111-111111111111', 'a0000000-0000-0000-0000-00000000000a', 'Camp One', 'RLSNOTE1');
insert into public.campaign_members (campaign_id, user_id, role) values
  ('11111111-1111-1111-1111-111111111111', 'a0000000-0000-0000-0000-00000000000a', 'dm'),
  ('11111111-1111-1111-1111-111111111111', 'b0000000-0000-0000-0000-00000000000b', 'player');

-- Helper: try an insert as a user (JWT claims + authenticated role). True if it went in,
-- false if RLS refused it.
create or replace function pg_temp.try_notify(as_user uuid, cid uuid, recipient uuid, actor uuid, t text)
returns boolean language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', as_user, 'role', 'authenticated')::text, true);
  set local role authenticated;
  begin
    insert into public.notifications (campaign_id, recipient_id, actor_id, type, payload)
    values (cid, recipient, actor, t, '{}'::jsonb);
  exception when insufficient_privilege then
    reset role;
    return false;
  end;
  reset role;
  return true;
end $$;
grant execute on function pg_temp.try_notify(uuid, uuid, uuid, uuid, text) to public;

do $$
declare
  a uuid := 'a0000000-0000-0000-0000-00000000000a';
  p uuid := 'b0000000-0000-0000-0000-00000000000b';
  d uuid := 'd0000000-0000-0000-0000-00000000000d';
  c1 uuid := '11111111-1111-1111-1111-111111111111';
  t text;
begin
  -- 1. A player can't send any GM-only type, nor a reminder, nor an unknown type.
  foreach t in array array['session_approved', 'session_declined', 'session_scheduled',
                           'session_rescheduled', 'session_reminder', 'made_up_type'] loop
    if pg_temp.try_notify(p, c1, a, p, t) then raise exception 'FAIL: player sent % to the GM', t; end if;
  end loop;

  -- 2. A player can still send each player type to the GM.
  foreach t in array array['session_suggested', 'session_rsvp'] loop
    if not pg_temp.try_notify(p, c1, a, p, t) then raise exception 'FAIL: player could not send %', t; end if;
  end loop;

  -- 3. The GM (campaign owner) can send each GM type to a player.
  foreach t in array array['session_approved', 'session_declined', 'session_scheduled', 'session_rescheduled'] loop
    if not pg_temp.try_notify(a, c1, p, a, t) then raise exception 'FAIL: GM could not send %', t; end if;
  end loop;

  -- 4. Even the GM can't send a reminder; only the service role (which bypasses RLS) does.
  if pg_temp.try_notify(a, c1, p, a, 'session_reminder') then raise exception 'FAIL: GM sent session_reminder'; end if;

  -- 5. A non-member can't send anything into the campaign.
  if pg_temp.try_notify(d, c1, a, d, 'session_suggested') then raise exception 'FAIL: stranger D sent a notification'; end if;

  -- 6. A player can't stamp another user as the actor (for example, posing as the GM).
  if pg_temp.try_notify(p, c1, a, a, 'session_suggested') then raise exception 'FAIL: player set actor_id to the GM'; end if;
  if pg_temp.try_notify(p, c1, a, a, 'session_rescheduled') then raise exception 'FAIL: player posed as GM with a GM type'; end if;

  -- 7. Exactly the 6 allowed inserts went in (2 from the player, 4 from the GM).
  if (select count(*) from public.notifications where campaign_id = c1) <> 6 then
    raise exception 'FAIL: expected 6 notifications, found %', (select count(*) from public.notifications where campaign_id = c1);
  end if;

  raise notice 'ALL NOTIFICATIONS INSERT RLS CHECKS PASSED';
end $$;

rollback;
