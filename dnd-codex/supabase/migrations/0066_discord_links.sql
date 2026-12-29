-- 0066: verified Discord voice links for the shared bot (T-304).
-- Run in Supabase -> SQL Editor. Safe to re-run.
--
-- Additive only: two new tables and two new functions. The code on `main` uses
-- none of them, so it keeps working.
--
-- A link is made only by the bot's /link command: the DM creates a one-time code
-- in the app, and a Discord server manager types it in their server. No browser
-- can create or change a link.

create table if not exists public.discord_links (
  campaign_id uuid primary key references public.campaigns(id) on delete cascade,
  guild_id text not null check (guild_id ~ '^[0-9]{5,25}$'),
  channel_id text not null check (channel_id ~ '^[0-9]{5,25}$'),
  guild_name text not null default '',
  channel_name text not null default '',
  -- The Discord application (bot) that made the link.
  bot_id text not null check (bot_id ~ '^[0-9]{5,25}$'),
  created_at timestamptz not null default now()
);
create index if not exists discord_links_channel_idx on public.discord_links (guild_id, channel_id);
create index if not exists discord_links_bot_idx on public.discord_links (bot_id, guild_id);
alter table public.discord_links enable row level security;

revoke all on public.discord_links from anon;
revoke insert, update, truncate, references, trigger on public.discord_links from authenticated;
grant select, delete on public.discord_links to authenticated;
-- The site endpoints read and remove links with the service role.
grant select, delete on public.discord_links to service_role;

drop policy if exists "discord_links read" on public.discord_links;
create policy "discord_links read" on public.discord_links for select to authenticated
  using (
    public.is_owner(campaign_id, (select auth.uid()))
    or public.is_member(campaign_id, (select auth.uid()))
  );

drop policy if exists "discord_links owner delete" on public.discord_links;
create policy "discord_links owner delete" on public.discord_links for delete to authenticated
  using (public.is_owner(campaign_id, (select auth.uid())));

-- One-time codes. Only the hash is stored. No client can touch this table.
create table if not exists public.discord_link_codes (
  code_hash text primary key,
  campaign_id uuid not null references public.campaigns(id) on delete cascade,
  expires_at timestamptz not null
);
create index if not exists discord_link_codes_campaign_idx on public.discord_link_codes (campaign_id);
alter table public.discord_link_codes enable row level security;
revoke all on public.discord_link_codes from anon, authenticated;

-- The app calls this to get a code. Only the campaign's owner gets one. The new
-- code replaces the campaign's earlier one, and expired codes are cleared.
create or replace function public.create_discord_link_code(cid uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  -- 32 characters without look-alikes (no 0, O, 1, I).
  alphabet constant text := '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
  bytes bytea;
  new_code text := '';
  i int;
begin
  if auth.uid() is null or not public.is_owner(cid, auth.uid()) then
    raise exception 'Only the campaign owner can create a link code.' using errcode = '42501';
  end if;

  -- A random UUID is a secure random source. Bytes 0-5 and 10-11 carry no
  -- fixed version bits.
  bytes := decode(replace(gen_random_uuid()::text, '-', ''), 'hex');
  foreach i in array array[0, 1, 2, 3, 4, 5, 10, 11] loop
    new_code := new_code || substr(alphabet, (get_byte(bytes, i) % 32) + 1, 1);
  end loop;

  delete from public.discord_link_codes where campaign_id = cid or expires_at < now();
  insert into public.discord_link_codes (code_hash, campaign_id, expires_at)
  values (encode(sha256(convert_to(new_code, 'UTF8')), 'hex'), cid, now() + interval '15 minutes');
  return new_code;
end;
$$;
revoke all on function public.create_discord_link_code(uuid) from public, anon;
grant execute on function public.create_discord_link_code(uuid) to authenticated;

-- The site calls this (service role only) when the bot redeems a code. Using up
-- the code and saving the link happen together, or not at all. Returns the
-- campaign's name, or null for a wrong, used, or expired code.
create or replace function public.redeem_discord_link_code(
  p_code_hash text,
  p_guild_id text,
  p_channel_id text,
  p_guild_name text,
  p_channel_name text,
  p_bot_id text
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  cid uuid;
  campaign_name text;
begin
  delete from public.discord_link_codes
  where code_hash = p_code_hash and expires_at > now()
  returning campaign_id into cid;
  if cid is null then
    return null;
  end if;

  insert into public.discord_links (campaign_id, guild_id, channel_id, guild_name, channel_name, bot_id)
  values (cid, p_guild_id, p_channel_id, p_guild_name, p_channel_name, p_bot_id)
  on conflict (campaign_id) do update set
    guild_id = excluded.guild_id,
    channel_id = excluded.channel_id,
    guild_name = excluded.guild_name,
    channel_name = excluded.channel_name,
    bot_id = excluded.bot_id,
    created_at = now();

  select name into campaign_name from public.campaigns where id = cid;
  return coalesce(campaign_name, '');
end;
$$;
revoke all on function public.redeem_discord_link_code(text, text, text, text, text, text) from public, anon, authenticated;
grant execute on function public.redeem_discord_link_code(text, text, text, text, text, text) to service_role;

-- Rollback (run in the SQL Editor to undo):
--   drop function if exists public.redeem_discord_link_code(text, text, text, text, text, text);
--   drop function if exists public.create_discord_link_code(uuid);
--   drop table if exists public.discord_link_codes;
--   drop table if exists public.discord_links;
