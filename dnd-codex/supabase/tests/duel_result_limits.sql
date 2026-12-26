-- Checks for migration 0064 (Daily Duel limits). Safe to run anywhere: everything happens in
-- one transaction that ends in ROLLBACK, so nothing is kept.
-- Run it in the Supabase SQL Editor after applying 0064, or against the local stack:
--   docker exec -i supabase_db_dnd-codex psql -U postgres -v ON_ERROR_STOP=1 < supabase/tests/duel_result_limits.sql
-- A failed check raises an exception with a message starting "FAIL:". If it ends with
-- "ALL DUEL LIMIT CHECKS PASSED", everything held.
--
-- The addresses are documentation-only ranges, so no real visitor uses them.

begin;

do $$
declare
  today date := (now() at time zone 'utc')::date;
  i int;
  n int;
  ok boolean;
begin
  -- A signed-out visitor, as the app calls it.
  perform set_config('role', 'anon', true);
  perform set_config('request.headers', '{"cf-connecting-ip":"203.0.113.5"}', true);

  for i in 1..20 loop
    ok := public.record_duel_result(today, 'standard', 'won', 3, 'h', 'f', '', gen_random_uuid());
    if not ok then raise exception 'FAIL: result % from one connection was refused', i; end if;
  end loop;
  ok := public.record_duel_result(today, 'standard', 'won', 3, 'h', 'f', '', gen_random_uuid());
  if ok then raise exception 'FAIL: result 21 from one connection was accepted'; end if;
  -- Picking another duel day does not reset the limit.
  ok := public.record_duel_result(today - 1, 'standard', 'won', 3, 'h', 'f', '', gen_random_uuid());
  if ok then raise exception 'FAIL: another duel day resets the limit'; end if;

  -- Another connection is not affected.
  perform set_config('request.headers', '{"cf-connecting-ip":"203.0.113.6"}', true);
  ok := public.record_duel_result(today, 'standard', 'lost', 3, 'h', 'f', '', gen_random_uuid());
  if not ok then raise exception 'FAIL: a second connection was refused'; end if;

  -- Addresses in one IPv6 block share a limit.
  for i in 1..20 loop
    perform set_config('request.headers', json_build_object('cf-connecting-ip', '2001:db8:1:2::' || i)::text, true);
    ok := public.record_duel_result(today, 'standard', 'won', 3, 'h', 'f', '', gen_random_uuid());
    if not ok then raise exception 'FAIL: IPv6 result % was refused', i; end if;
  end loop;
  perform set_config('request.headers', '{"cf-connecting-ip":"2001:db8:1:2:ffff::1"}', true);
  ok := public.record_duel_result(today, 'standard', 'won', 3, 'h', 'f', '', gen_random_uuid());
  if ok then raise exception 'FAIL: a new address in the same IPv6 block got a new limit'; end if;

  -- A request with no address still works.
  perform set_config('request.headers', '', true);
  ok := public.record_duel_result(today, 'standard', 'won', 3, 'h', 'f', '', gen_random_uuid());
  if not ok then raise exception 'FAIL: a request with no address was refused'; end if;

  -- Visitors cannot read or change the new tables.
  begin
    select count(*) into n from public.duel_sources;
    raise exception 'FAIL: a visitor can read duel_sources';
  exception when insufficient_privilege then null;
  end;
  begin
    select count(*) into n from public.duel_day_salts;
    raise exception 'FAIL: a visitor can read duel_day_salts';
  exception when insufficient_privilege then null;
  end;

  perform set_config('role', 'postgres', true);
  -- Only hashes are stored, never an address.
  select count(*) into n from public.duel_sources where source !~ '^[0-9a-f]{64}$';
  if n <> 0 then raise exception 'FAIL: something other than a hash is stored'; end if;
end $$;

select 'ALL DUEL LIMIT CHECKS PASSED' as result;

rollback;
