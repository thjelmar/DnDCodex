-- Checks for migration 0066 (verified Discord links). Safe to run anywhere:
-- everything happens in one transaction that ends in ROLLBACK, so nothing is kept.
-- Run it in the Supabase SQL Editor after applying 0066. A failed check raises an
-- error starting "FAIL:". No error means every check passed.
--
-- Cast: A owns campaign 1, P is a player in it, S is a stranger.

begin;

insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data, created_at, updated_at)
values
  ('a0000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'dl-a@example.test', '{"full_name":"Alice GM"}', now(), now()),
  ('b0000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'dl-p@example.test', '{"full_name":"Pat Player"}', now(), now()),
  ('d0000000-0000-0000-0000-00000000000d', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'dl-s@example.test', '{"full_name":"Sam Stranger"}', now(), now());

insert into public.campaigns (id, owner_id, name, join_code) values
  ('11111111-1111-1111-1111-111111111111', 'a0000000-0000-0000-0000-00000000000a', 'Camp One', 'DLTEST01');
insert into public.campaign_members (campaign_id, user_id, role) values
  ('11111111-1111-1111-1111-111111111111', 'a0000000-0000-0000-0000-00000000000a', 'dm'),
  ('11111111-1111-1111-1111-111111111111', 'b0000000-0000-0000-0000-00000000000b', 'player');

create or replace function pg_temp.act_as(as_user uuid)
returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', as_user, 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', as_user::text, true);
  perform set_config('role', 'authenticated', true);
end $$;

-- Runs one statement as a user. Returns false when the database refuses it.
create or replace function pg_temp.allowed(as_user uuid, stmt text)
returns boolean language plpgsql as $$
declare n bigint;
begin
  perform pg_temp.act_as(as_user);
  begin
    execute stmt;
    get diagnostics n = row_count;
  exception when insufficient_privilege then
    perform set_config('role', 'postgres', true);
    return false;
  end;
  perform set_config('role', 'postgres', true);
  return n > 0;
end $$;
grant execute on function pg_temp.act_as(uuid) to public;
grant execute on function pg_temp.allowed(uuid, text) to public;

do $$
declare
  a uuid := 'a0000000-0000-0000-0000-00000000000a';
  p uuid := 'b0000000-0000-0000-0000-00000000000b';
  s uuid := 'd0000000-0000-0000-0000-00000000000d';
  camp uuid := '11111111-1111-1111-1111-111111111111';
  code text;
  hash text;
  got text;
begin
  -- Only the owner can create a code.
  if pg_temp.allowed(p, format('select public.create_discord_link_code(%L)', camp)) then raise exception 'FAIL: a player created a code'; end if;
  if pg_temp.allowed(s, format('select public.create_discord_link_code(%L)', camp)) then raise exception 'FAIL: a stranger created a code'; end if;
  if has_function_privilege('anon', 'public.create_discord_link_code(uuid)', 'execute') then raise exception 'FAIL: anon can create codes'; end if;

  perform pg_temp.act_as(a);
  select public.create_discord_link_code(camp) into code;
  perform set_config('role', 'postgres', true);
  if code !~ '^[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{8}$' then raise exception 'FAIL: odd code %', code; end if;
  hash := encode(sha256(convert_to(code, 'UTF8')), 'hex');

  -- Browsers can't read the codes or redeem one.
  if pg_temp.allowed(a, 'select * from public.discord_link_codes') then raise exception 'FAIL: owner read the codes'; end if;
  if has_function_privilege('authenticated', 'public.redeem_discord_link_code(text,text,text,text,text,text)', 'execute')
     or has_function_privilege('anon', 'public.redeem_discord_link_code(text,text,text,text,text,text)', 'execute') then
    raise exception 'FAIL: a browser can redeem codes';
  end if;

  -- A wrong code gets nothing. The right one works once.
  if public.redeem_discord_link_code('nope', '111111', '222222', 'G', 'C', '333333') is not null then raise exception 'FAIL: wrong code worked'; end if;
  got := public.redeem_discord_link_code(hash, '111111', '222222', 'Guild', 'game-night', '333333');
  if got is distinct from 'Camp One' then raise exception 'FAIL: redeem returned %', got; end if;
  if public.redeem_discord_link_code(hash, '111111', '222222', 'G', 'C', '333333') is not null then raise exception 'FAIL: code worked twice'; end if;

  -- An expired code gets nothing.
  insert into public.discord_link_codes values ('old', camp, now() - interval '1 minute');
  if public.redeem_discord_link_code('old', '111111', '222222', 'G', 'C', '333333') is not null then raise exception 'FAIL: expired code worked'; end if;

  -- The owner and members read the link. A stranger sees nothing.
  if not pg_temp.allowed(a, 'select * from public.discord_links') then raise exception 'FAIL: owner cannot read the link'; end if;
  if not pg_temp.allowed(p, 'select * from public.discord_links') then raise exception 'FAIL: member cannot read the link'; end if;
  if pg_temp.allowed(s, 'select * from public.discord_links') then raise exception 'FAIL: stranger read the link'; end if;

  -- No browser creates or changes a link.
  if pg_temp.allowed(a, format('insert into public.discord_links (campaign_id, guild_id, channel_id, bot_id) values (%L, ''999999'', ''999999'', ''999999'') on conflict do nothing', camp)) then raise exception 'FAIL: owner inserted a link'; end if;
  if pg_temp.allowed(a, 'update public.discord_links set channel_id = ''999999''') then raise exception 'FAIL: owner changed the link'; end if;
  if pg_temp.allowed(p, 'update public.discord_links set channel_id = ''999999''') then raise exception 'FAIL: member changed the link'; end if;

  -- Only the owner deletes it.
  if pg_temp.allowed(p, 'delete from public.discord_links') then raise exception 'FAIL: member deleted the link'; end if;
  if pg_temp.allowed(s, 'delete from public.discord_links') then raise exception 'FAIL: stranger deleted the link'; end if;
  if not pg_temp.allowed(a, 'delete from public.discord_links') then raise exception 'FAIL: owner could not delete the link'; end if;

  raise notice 'ALL DISCORD LINK CHECKS PASSED';
end $$;

rollback;
