-- Security N1: stop players from posting fake GM or system notifications.
--
-- Before: policy "notifications create" (0029, rewritten in 0039) checked that
-- actor_id is the caller and that caller and recipient share the campaign. It
-- didn't limit `type`, so any player could send a member (the GM included) a
-- 'session_rescheduled' or 'session_reminder' notification, for example
-- "Session moved to Saturday".
--
-- After: the insert policy limits each type to the role that sends it today.
--
--   type                  sender              app caller (src/auth/cloud.ts)
--   session_suggested     any member          notifyDaySuggested (player -> GM)
--   session_rsvp          any member          notifyRsvp (player -> GM)
--   session_approved      campaign owner      notifySuggestionDecision (GM -> player)
--   session_declined      campaign owner      notifySuggestionDecision (GM -> player)
--   session_scheduled     campaign owner      notifyScheduleSet (GM -> party)
--   session_rescheduled   campaign owner      notifyScheduleSet (GM -> party)
--   session_reminder      service role only   functions/api/reminders-tick.ts
--
-- The GM-side callers run only after an owner-only write succeeds
-- (session_schedule and session_candidates are owner-write under RLS), so the
-- current app already sends those types only as the owner. The service role
-- bypasses RLS, so reminders keep working. Any other type is refused.
--
-- Additive and safe to re-run. It deletes no data. Run in Supabase -> SQL Editor.

begin;

drop policy if exists "notifications create" on public.notifications;
create policy "notifications create" on public.notifications for insert to authenticated
  with check (
    actor_id = (select auth.uid())
    and public.is_member(campaign_id, (select auth.uid()))
    and public.is_member(campaign_id, recipient_id)
    and (
      type in ('session_suggested', 'session_rsvp')
      or (
        type in ('session_approved', 'session_declined', 'session_scheduled', 'session_rescheduled')
        and public.is_owner(campaign_id, (select auth.uid()))
      )
    )
  );

commit;

-- Rollback (restores the 0039 policy, which lets any member send any type):
--   drop policy if exists "notifications create" on public.notifications;
--   create policy "notifications create" on public.notifications for insert to authenticated
--     with check (
--       actor_id = (select auth.uid())
--       and public.is_member(campaign_id, (select auth.uid()))
--       and public.is_member(campaign_id, recipient_id)
--     );
