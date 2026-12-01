-- Security audit 2, N2: the Discord voice roster moves to a PRIVATE Realtime
-- channel keyed on the campaign.
--
-- Before: the voice bot broadcast on the PUBLIC topic "voice:<Discord channel id>"
-- with the anon key, so anyone who knew the channel id could read the roster or
-- broadcast a fake one (including a false "not recording" signal).
--
-- After: the Pages Function /api/voice-roster (called by the bot with a shared
-- secret) broadcasts server-side with the service role on the private topic
-- "voice:<campaign uuid>". This policy lets only that campaign's members and owner
-- JOIN (select). There is deliberately NO insert policy for "voice:%": no browser
-- client, member or not, can broadcast a roster. Only the server can, and the
-- service role bypasses RLS.
--
-- Additive and safe to re-run: one new policy on realtime.messages, no table,
-- column, or function changes. The old public "voice:<Discord id>" topic keeps
-- working for the app on `main` until the release (public channels skip these
-- policies). Run this in the Supabase SQL Editor.

drop policy if exists "campaign members receive voice roster" on realtime.messages;
create policy "campaign members receive voice roster"
on realtime.messages for select to authenticated
using (
  realtime.messages.extension = 'broadcast'
  and (select realtime.topic()) like 'voice:%'
  and (
    -- Only a well-formed campaign uuid reaches the cast; anything else is denied
    -- instead of raising an error.
    case
      when substr((select realtime.topic()), 7) ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
      then public.is_member(substr((select realtime.topic()), 7)::uuid, (select auth.uid()))
        or public.is_owner(substr((select realtime.topic()), 7)::uuid, (select auth.uid()))
      else false
    end
  )
);

-- Rollback (run in the SQL Editor to undo):
--   drop policy if exists "campaign members receive voice roster" on realtime.messages;
