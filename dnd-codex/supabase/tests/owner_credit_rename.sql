-- Checks for migration 0057 (owner credit rename). Safe to run anywhere: one transaction
-- that ends in ROLLBACK, so nothing is kept.
-- Run it in the Supabase SQL Editor after applying 0057, or against the local stack:
--   docker exec -i supabase_db_dnd-codex psql -U postgres -v ON_ERROR_STOP=1 < supabase/tests/owner_credit_rename.sql
-- A failed check raises an exception starting "FAIL:". If the final notice reads
-- "ALL OWNER CREDIT CHECKS PASSED", everything held.

begin;

do $$
declare n int;
begin
  select count(*) into n from public.battle_map_templates
   where credit = 'Original map by the D&D Codex owner';
  if n <> 0 then
    raise exception 'FAIL: % row(s) still hold the old owner credit', n;
  end if;
  -- Re-running the update must be a no-op.
  update public.battle_map_templates
     set credit = 'Original map by Tavernbreaker Targ'
   where credit = 'Original map by the D&D Codex owner';
  get diagnostics n = row_count;
  if n <> 0 then
    raise exception 'FAIL: the update was not idempotent (% rows)', n;
  end if;
  raise notice 'ALL OWNER CREDIT CHECKS PASSED';
end $$;

rollback;
