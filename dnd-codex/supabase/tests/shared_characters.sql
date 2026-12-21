-- Checks for migration 0061 (shared_characters). Safe to run anywhere: one transaction that
-- ends in ROLLBACK, so nothing is kept.
-- Run it in the Supabase SQL Editor after applying 0061, or against the local stack:
--   docker exec -i supabase_db_dnd-codex psql -U postgres -v ON_ERROR_STOP=1 < supabase/tests/shared_characters.sql
-- A failed check raises an exception starting "FAIL:". If the final notice reads
-- "ALL SHARED CHARACTER CHECKS PASSED", everything held.
--
-- Cast: G owns campaign 1, P and Q are players in it, H owns a different campaign 2.

begin;

insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data, created_at, updated_at)
values
  ('a0000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'shc-g@example.test', '{"full_name":"Gina GM"}', now(), now()),
  ('b0000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'shc-p@example.test', '{"full_name":"Pat Player"}', now(), now()),
  ('c0000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'shc-q@example.test', '{"full_name":"Quinn Player"}', now(), now()),
  ('d0000000-0000-0000-0000-0000000000d1', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'shc-h@example.test', '{"full_name":"Hal Other GM"}', now(), now());

insert into public.campaigns (id, owner_id, name, join_code) values
  ('11111111-1111-1111-1111-1111111111a1', 'a0000000-0000-0000-0000-0000000000a1', 'Camp One', 'SHCHAR01'),
  ('22222222-2222-2222-2222-2222222222a2', 'd0000000-0000-0000-0000-0000000000d1', 'Camp Two', 'SHCHAR02');
insert into public.campaign_members (campaign_id, user_id, role) values
  ('11111111-1111-1111-1111-1111111111a1', 'a0000000-0000-0000-0000-0000000000a1', 'dm'),
  ('11111111-1111-1111-1111-1111111111a1', 'b0000000-0000-0000-0000-0000000000b1', 'player'),
  ('11111111-1111-1111-1111-1111111111a1', 'c0000000-0000-0000-0000-0000000000c1', 'player'),
  ('22222222-2222-2222-2222-2222222222a2', 'd0000000-0000-0000-0000-0000000000d1', 'dm');

create function pg_temp.as_user(uid uuid) returns void language plpgsql as $$
begin
  reset role;
  perform set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
  set local role authenticated;
end $$;
grant execute on function pg_temp.as_user(uuid) to public;

do $$
declare n int; ok boolean;
begin
  -- 1. A player can write their own row.
  perform pg_temp.as_user('b0000000-0000-0000-0000-0000000000b1');
  insert into public.shared_characters (campaign_id, user_id, character_id, snapshot)
  values ('11111111-1111-1111-1111-1111111111a1', 'b0000000-0000-0000-0000-0000000000b1', 'char-p', '{"name":"Vara","sheet":{"level":3}}');
  update public.shared_characters set snapshot = '{"name":"Vara","sheet":{"level":4}}'
   where campaign_id = '11111111-1111-1111-1111-1111111111a1' and user_id = 'b0000000-0000-0000-0000-0000000000b1';
  get diagnostics n = row_count;
  if n <> 1 then raise exception 'FAIL: player could not update their own row'; end if;

  -- 2. The player can read it back.
  select count(*) into n from public.shared_characters;
  if n <> 1 then raise exception 'FAIL: player does not see their own row (%)', n; end if;

  -- 3. A player cannot write a row for someone else.
  begin
    insert into public.shared_characters (campaign_id, user_id, character_id, snapshot)
    values ('11111111-1111-1111-1111-1111111111a1', 'c0000000-0000-0000-0000-0000000000c1', 'char-q', '{"name":"Fake"}');
    raise exception 'FAIL: player wrote a row for another player';
  exception when insufficient_privilege then null;
  end;

  -- 4. A player cannot write a row for a campaign they are not in.
  begin
    insert into public.shared_characters (campaign_id, user_id, character_id, snapshot)
    values ('22222222-2222-2222-2222-2222222222a2', 'b0000000-0000-0000-0000-0000000000b1', 'char-p', '{"name":"Vara"}');
    raise exception 'FAIL: player wrote a row in a campaign they are not in';
  exception when insufficient_privilege then null;
  end;

  -- 5. Notes and backstory keys are refused by the table itself.
  begin
    update public.shared_characters set snapshot = '{"name":"Vara","backstory":"secret"}'
     where user_id = 'b0000000-0000-0000-0000-0000000000b1';
    raise exception 'FAIL: a snapshot with backstory was accepted';
  exception when check_violation then null;
  end;

  -- 6. Another player in the same campaign cannot read it, change it or delete it.
  perform pg_temp.as_user('c0000000-0000-0000-0000-0000000000c1');
  select count(*) into n from public.shared_characters;
  if n <> 0 then raise exception 'FAIL: another player can read the row (%)', n; end if;
  update public.shared_characters set snapshot = '{"name":"Hacked"}' where user_id = 'b0000000-0000-0000-0000-0000000000b1';
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'FAIL: another player updated the row'; end if;
  delete from public.shared_characters where user_id = 'b0000000-0000-0000-0000-0000000000b1';
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'FAIL: another player deleted the row'; end if;

  -- 7. The owner of a different campaign cannot read it.
  perform pg_temp.as_user('d0000000-0000-0000-0000-0000000000d1');
  select count(*) into n from public.shared_characters;
  if n <> 0 then raise exception 'FAIL: another campaign''s owner can read the row (%)', n; end if;

  -- 8. The owner of the campaign can read it.
  perform pg_temp.as_user('a0000000-0000-0000-0000-0000000000a1');
  select count(*) into n from public.shared_characters where campaign_id = '11111111-1111-1111-1111-1111111111a1';
  if n <> 1 then raise exception 'FAIL: the owner cannot read the row (%)', n; end if;

  -- 9. The owner cannot write a row for a player.
  begin
    insert into public.shared_characters (campaign_id, user_id, character_id, snapshot)
    values ('11111111-1111-1111-1111-1111111111a1', 'c0000000-0000-0000-0000-0000000000c1', 'char-q', '{"name":"Fake"}');
    raise exception 'FAIL: the owner wrote a row for a player';
  exception when insufficient_privilege then null;
  end;

  -- 10. Once a player is removed from the campaign, the owner stops seeing the row.
  reset role;
  delete from public.campaign_members
   where campaign_id = '11111111-1111-1111-1111-1111111111a1' and user_id = 'b0000000-0000-0000-0000-0000000000b1';
  perform pg_temp.as_user('a0000000-0000-0000-0000-0000000000a1');
  select count(*) into n from public.shared_characters;
  if n <> 0 then raise exception 'FAIL: the owner still sees a removed player''s row (%)', n; end if;

  -- 11. The player can still delete their own row after being removed.
  perform pg_temp.as_user('b0000000-0000-0000-0000-0000000000b1');
  delete from public.shared_characters where user_id = 'b0000000-0000-0000-0000-0000000000b1';
  get diagnostics n = row_count;
  if n <> 1 then raise exception 'FAIL: the player could not delete their own row'; end if;

  -- 12. Signed-out users (anon) have no access.
  reset role;
  set local role anon;
  begin
    perform 1 from public.shared_characters;
    raise exception 'FAIL: anon can read shared_characters';
  exception when insufficient_privilege then null;
  end;
  reset role;

  raise notice 'ALL SHARED CHARACTER CHECKS PASSED';
end $$;

rollback;
