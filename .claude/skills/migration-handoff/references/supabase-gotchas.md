# Supabase gotchas

## Function privileges

- Supabase's default privileges grant EXECUTE to `anon` and `authenticated` on
  every new public function, so `revoke ... from public` alone does nothing.
  Revoke from `anon` by name.
- Every RLS policy is `to authenticated`, so `anon` never needs app functions.
- Deliberate exceptions (don't "fix"): the Daily Duel functions
  `record_duel_result`, `get_duel_lean`, `get_duel_stats` are granted to `anon`
  on purpose (migration 0041). Their tables have RLS on with no policies.

## Known advisor lints that are intentional

- `authenticated` can execute `join_campaign`, `move_scene_token`,
  `set_my_color` (they check `auth.uid()` inside), and `is_member`, `is_owner`
  (RLS needs them).
- Leaked-password protection is off: sign-in is OAuth-only.

## Policy performance

- Write `(select auth.uid())` in policies, not bare `auth.uid()`, so Postgres
  evaluates it once per query (migration 0039).
- Add an index for any foreign key a policy filters on.

## Triggers that pin identity

- When users may update a row but must not change who owns it, add a
  `before update` trigger that copies the old owner columns onto `new`
  (pattern: `shares_keep_identity`, migration 0055).
