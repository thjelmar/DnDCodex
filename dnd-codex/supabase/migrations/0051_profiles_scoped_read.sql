-- Security H4: stop every signed-in user from reading every profile.
--
-- Before: policy "profiles readable by authenticated" used (true), so any
-- account could call GET /rest/v1/profiles and list every user's display name,
-- avatar, theme and reminder prefs. handle_new_user also copied the sign-in
-- email into display_name when the provider sent no name.
--
-- After:
--   * you can read your own profile row;
--   * you can read the profile of anyone who shares a campaign with you
--     (other members of your campaigns, the owner of a campaign you belong to,
--     and the members of a campaign you own);
--   * new users with no provider name get 'Player', never an email.
-- Write policy ("users manage own profile") is unchanged.
--
-- Additive and safe to re-run. It deletes no data and drops no columns.
-- preview_campaign() (0037) is security definer, so invite previews still show
-- the GM's name to non-members. Run in Supabase -> SQL Editor.

begin;

-- 1. Helper: do the caller and `other` share a campaign? Security definer so it
--    reads campaign_members / campaigns without re-entering their RLS.
create or replace function public.shares_campaign_with_me(other uuid)
returns boolean
language sql
security definer
set search_path = ''
stable
as $$
  select
    -- both are members of one campaign
    exists (
      select 1
      from public.campaign_members me
      join public.campaign_members them on them.campaign_id = me.campaign_id
      where me.user_id = (select auth.uid()) and them.user_id = other
    )
    -- `other` owns a campaign I belong to
    or exists (
      select 1
      from public.campaign_members me
      join public.campaigns c on c.id = me.campaign_id
      where me.user_id = (select auth.uid()) and c.owner_id = other
    )
    -- I own a campaign `other` belongs to
    or exists (
      select 1
      from public.campaigns c
      join public.campaign_members them on them.campaign_id = c.id
      where c.owner_id = (select auth.uid()) and them.user_id = other
    );
$$;

revoke all on function public.shares_campaign_with_me(uuid) from public, anon;
grant execute on function public.shares_campaign_with_me(uuid) to authenticated;

-- 2. Replace the read-everything policy.
drop policy if exists "profiles readable by authenticated" on public.profiles;
drop policy if exists "profiles readable by self or campaign" on public.profiles;
create policy "profiles readable by self or campaign"
  on public.profiles for select
  to authenticated
  using (
    id = (select auth.uid())
    or public.shares_campaign_with_me(id)
  );

-- 3. L2: wrappers that use the caller's own id, so the app and policies do not
--    need to pass a caller-chosen uid. is_member/is_owner keep working
--    unchanged for the existing policies and old app code.
create or replace function public.is_member_me(cid uuid)
returns boolean
language sql
security definer
set search_path = ''
stable
as $$
  select exists (
    select 1 from public.campaign_members m
    where m.campaign_id = cid and m.user_id = (select auth.uid())
  );
$$;

create or replace function public.is_owner_me(cid uuid)
returns boolean
language sql
security definer
set search_path = ''
stable
as $$
  select exists (
    select 1 from public.campaigns c
    where c.id = cid and c.owner_id = (select auth.uid())
  );
$$;

revoke all on function public.is_member_me(uuid) from public, anon;
revoke all on function public.is_owner_me(uuid) from public, anon;
grant execute on function public.is_member_me(uuid) to authenticated;
grant execute on function public.is_owner_me(uuid) to authenticated;

-- 4. New users: never fall back to the email address.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  insert into public.profiles (id, display_name, avatar_url)
  values (
    new.id,
    coalesce(
      nullif(trim(new.raw_user_meta_data->>'full_name'), ''),
      nullif(trim(new.raw_user_meta_data->>'name'), ''),
      nullif(trim(new.raw_user_meta_data->>'user_name'), ''),
      'Player'
    ),
    new.raw_user_meta_data->>'avatar_url'
  )
  on conflict (id) do nothing;
  return new;
end;
$$;
revoke all on function public.handle_new_user() from public, anon, authenticated;

-- 5. One-off cleanup: an existing display_name that is the account's email, or
--    looks like an email address, becomes 'Player'. Users can rename in Preferences.
update public.profiles p
set display_name = 'Player'
where p.display_name is not null
  and (
    p.display_name ~ '^[^[:space:]@]+@[^[:space:]@]+$'
    or lower(p.display_name) = (
      select lower(u.email) from auth.users u where u.id = p.id
    )
  );

-- Same for an avatar_url that holds an email (defensive; the trigger never did this).
update public.profiles
set avatar_url = null
where avatar_url ~ '^[^[:space:]@/:]+@[^[:space:]@/:]+$';

commit;

-- Rollback (restores the old, wide-open policy; the display-name cleanup is not undone):
--   drop policy if exists "profiles readable by self or campaign" on public.profiles;
--   create policy "profiles readable by authenticated"
--     on public.profiles for select to authenticated using (true);
