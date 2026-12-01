-- Security M2: stop campaign owners from adding other people to campaign_members.
--
-- Before: policy "members insert by owner" (0002, rewritten in 0039) checked only
-- that the caller owns the campaign. An owner could insert ANY user id as a
-- member, and the reminder job would then email that person from the
-- squonkstable.com sender (a spam and phishing path).
--
-- After: an owner can insert only their own row (the GM's 'dm' row that the app
-- upserts when it registers or syncs a campaign). Everyone else joins through
-- join_campaign(code), which is security definer and always inserts the caller
-- (auth.uid()), so it does not depend on this policy.
--
-- The app never inserts another user's membership row: src/auth/cloud.ts and
-- src/lib/sync.ts insert only { user_id: ownerId } for the signed-in owner, so
-- old and new app code keep working against this policy.
--
-- Additive and safe to re-run. It deletes no data and leaves existing members
-- in place. Run in Supabase -> SQL Editor.

begin;

drop policy if exists "members insert by owner" on public.campaign_members;
drop policy if exists "members insert own row by owner" on public.campaign_members;
create policy "members insert own row by owner"
  on public.campaign_members for insert
  to authenticated
  with check (
    user_id = (select auth.uid())
    and public.is_owner(campaign_id, (select auth.uid()))
  );

commit;

-- Rollback (restores the old policy, which lets an owner add anyone):
--   drop policy if exists "members insert own row by owner" on public.campaign_members;
--   create policy "members insert by owner" on public.campaign_members for insert to authenticated
--     with check (public.is_owner(campaign_id, (select auth.uid())));
