-- Realtime authorization checks for migration 0054 (private voice roster topic) and the
-- existing map pings rules (0046). Safe to run anywhere: everything happens in one
-- transaction that ends in ROLLBACK, so nothing is kept.
-- Run it in the Supabase SQL Editor after applying 0054, or against the local stack:
--   docker exec -i supabase_db_dnd-codex psql -U postgres -v ON_ERROR_STOP=1 < supabase/tests/voice_roster_rls.sql
-- A failed check raises an exception with a message starting "FAIL:". If the
-- final notice reads "ALL VOICE ROSTER RLS CHECKS PASSED", everything held.
--
-- Realtime decides "may join" (select) and "may send" (insert) on a private channel by
-- running these same policies against realtime.messages with realtime.topic set to the
-- channel's topic. The helpers below do exactly that, as a given user (or anon).
--
-- Cast: A owns campaign 1, P is a player in campaign 1, S is a stranger (member of nothing).

begin;

insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data, created_at, updated_at)
values
  ('a0000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'rls-a@example.test', '{"full_name":"Alice GM"}', now(), now()),
  ('b0000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'rls-p@example.test', '{"full_name":"Pat Player"}', now(), now()),
  ('d0000000-0000-0000-0000-00000000000d', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'rls-s@example.test', '{"full_name":"Sam Stranger"}', now(), now());

insert into public.campaigns (id, owner_id, name, join_code) values
  ('11111111-1111-1111-1111-111111111111', 'a0000000-0000-0000-0000-00000000000a', 'Camp One', 'RLSVOICE');
insert into public.campaign_members (campaign_id, user_id, role) values
  ('11111111-1111-1111-1111-111111111111', 'a0000000-0000-0000-0000-00000000000a', 'dm'),
  ('11111111-1111-1111-1111-111111111111', 'b0000000-0000-0000-0000-00000000000b', 'player');

-- One broadcast row per topic, written as the server would (postgres bypasses RLS).
insert into realtime.messages (topic, extension, event, payload, private) values
  ('voice:11111111-1111-1111-1111-111111111111', 'broadcast', 'voice', '{}', true),
  ('voice:not-a-uuid', 'broadcast', 'voice', '{}', true),
  ('pings:11111111-1111-1111-1111-111111111111', 'broadcast', 'm', '{}', true);

-- Act as a user: JWT claims plus the role. A null user means the anon role.
create or replace function pg_temp.act_as(as_user uuid, topic text)
returns void language plpgsql as $$
begin
  if as_user is null then
    perform set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
    perform set_config('role', 'anon', true);
  else
    perform set_config('request.jwt.claims', json_build_object('sub', as_user, 'role', 'authenticated')::text, true);
    perform set_config('role', 'authenticated', true);
  end if;
  perform set_config('realtime.topic', topic, true);
end $$;

-- May this user join (receive on) the private topic?
create or replace function pg_temp.can_join(as_user uuid, t text)
returns boolean language plpgsql as $$
declare n int;
begin
  perform pg_temp.act_as(as_user, t);
  begin
    select count(*) into n from realtime.messages where topic = t and extension = 'broadcast';
  exception when insufficient_privilege then
    n := 0;
  end;
  perform set_config('role', 'postgres', true);
  return n > 0;
end $$;

-- May this user broadcast (send) on the private topic?
create or replace function pg_temp.can_send(as_user uuid, t text)
returns boolean language plpgsql as $$
begin
  perform pg_temp.act_as(as_user, t);
  begin
    insert into realtime.messages (topic, extension, event, payload, private)
    values (t, 'broadcast', 'voice', '{"members":[],"recording":false}', true);
  exception when insufficient_privilege then
    perform set_config('role', 'postgres', true);
    return false;
  end;
  perform set_config('role', 'postgres', true);
  return true;
end $$;
grant execute on function pg_temp.act_as(uuid, text) to public;
grant execute on function pg_temp.can_join(uuid, text) to public;
grant execute on function pg_temp.can_send(uuid, text) to public;

do $$
declare
  a uuid := 'a0000000-0000-0000-0000-00000000000a';
  p uuid := 'b0000000-0000-0000-0000-00000000000b';
  s uuid := 'd0000000-0000-0000-0000-00000000000d';
  voice text := 'voice:11111111-1111-1111-1111-111111111111';
  pings text := 'pings:11111111-1111-1111-1111-111111111111';
begin
  -- 1. The policy is in place, and there is no insert policy for voice topics.
  if not exists (select 1 from pg_policies where schemaname = 'realtime' and tablename = 'messages'
                 and policyname = 'campaign members receive voice roster') then
    raise exception 'FAIL: policy "campaign members receive voice roster" is missing';
  end if;

  -- 2. A campaign member (player) and the owner can join voice:<campaign id>.
  if not pg_temp.can_join(p, voice) then raise exception 'FAIL: member P could not join the voice topic'; end if;
  if not pg_temp.can_join(a, voice) then raise exception 'FAIL: owner A could not join the voice topic'; end if;

  -- 3. A non-member and an anonymous client cannot join.
  if pg_temp.can_join(s, voice) then raise exception 'FAIL: stranger S joined the voice topic'; end if;
  if pg_temp.can_join(null, voice) then raise exception 'FAIL: anon joined the voice topic'; end if;

  -- 4. A topic that isn't a campaign uuid is denied without an error.
  if pg_temp.can_join(p, 'voice:not-a-uuid') then raise exception 'FAIL: member joined a malformed voice topic'; end if;

  -- 5. Nobody can broadcast a roster from a client: not the owner, a member, a stranger,
  --    or anon. Only the server (service role, through /api/voice-roster) sends it.
  if pg_temp.can_send(a, voice) then raise exception 'FAIL: owner A broadcast on the voice topic'; end if;
  if pg_temp.can_send(p, voice) then raise exception 'FAIL: member P broadcast on the voice topic'; end if;
  if pg_temp.can_send(s, voice) then raise exception 'FAIL: stranger S broadcast on the voice topic'; end if;
  if pg_temp.can_send(null, voice) then raise exception 'FAIL: anon broadcast on the voice topic'; end if;

  -- 6. The map pings rules (0046) still hold: members join and send, strangers and anon don't.
  if not pg_temp.can_join(p, pings) then raise exception 'FAIL: member P could not join pings'; end if;
  if not pg_temp.can_send(p, pings) then raise exception 'FAIL: member P could not send pings'; end if;
  if not pg_temp.can_send(a, pings) then raise exception 'FAIL: owner A could not send pings'; end if;
  if pg_temp.can_join(s, pings) then raise exception 'FAIL: stranger S joined pings'; end if;
  if pg_temp.can_send(s, pings) then raise exception 'FAIL: stranger S sent pings'; end if;
  if pg_temp.can_join(null, pings) then raise exception 'FAIL: anon joined pings'; end if;
  if pg_temp.can_send(null, pings) then raise exception 'FAIL: anon sent pings'; end if;

  raise notice 'ALL VOICE ROSTER RLS CHECKS PASSED';
end $$;

rollback;
