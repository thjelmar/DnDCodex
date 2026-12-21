-- T-270: the Game Master sees each player's active character, read-only.
--
-- One new table. A player's app writes one row per campaign they joined: a snapshot of the
-- character they have marked active there. Only the campaign owner (the Game Master) can
-- read other people's rows. The snapshot holds the sheet (stats, spells, inventory, money)
-- and NEVER the notes or backstory: the app builds it from an explicit list of fields, and
-- the check constraints below refuse the keys that would carry them.
--
-- Additive and safe to re-run. The app on `main` never reads or writes this table.
-- Run this in the Supabase SQL Editor before the app code that uses it ships to `main`.

create table if not exists public.shared_characters (
  campaign_id uuid not null references public.campaigns(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  -- The player's local character id, so the app can tell which character it shared.
  character_id text not null,
  snapshot jsonb not null,
  updated_at timestamptz not null default now(),
  primary key (campaign_id, user_id),
  constraint shared_characters_snapshot_ok check (
    jsonb_typeof(snapshot) = 'object'
    and length(snapshot::text) <= 200000
    and not (snapshot ?| array['notes', 'backstory', 'body', 'description'])
  )
);

alter table public.shared_characters enable row level security;

-- Policies filter on user_id too, and `primary key (campaign_id, user_id)` covers both.

-- Read: the Game Master, but only for people who are still members; and a player reads
-- their own row.
drop policy if exists "shared characters read" on public.shared_characters;
create policy "shared characters read" on public.shared_characters for select to authenticated
  using (
    user_id = (select auth.uid())
    or (public.is_owner(campaign_id, (select auth.uid())) and public.is_member(campaign_id, user_id))
  );

-- Write: a player writes only their own row, and only in a campaign they belong to.
drop policy if exists "shared characters insert" on public.shared_characters;
create policy "shared characters insert" on public.shared_characters for insert to authenticated
  with check (user_id = (select auth.uid()) and public.is_member(campaign_id, (select auth.uid())));

drop policy if exists "shared characters update" on public.shared_characters;
create policy "shared characters update" on public.shared_characters for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()) and public.is_member(campaign_id, (select auth.uid())));

-- Delete: a player removes their own row (leaving, or changing character); the Game Master
-- can clear a row too.
drop policy if exists "shared characters delete" on public.shared_characters;
create policy "shared characters delete" on public.shared_characters for delete to authenticated
  using (user_id = (select auth.uid()) or public.is_owner(campaign_id, (select auth.uid())));

-- Only signed-in users touch this table.
revoke all on public.shared_characters from anon;
grant select, insert, update, delete on public.shared_characters to authenticated;
