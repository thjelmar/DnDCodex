-- 0064: Daily Duel results get a per-connection daily limit (T-299).
-- Run in Supabase -> SQL Editor. Safe to re-run.
--
-- Additive: two new tables, and record_duel_result keeps its name, arguments and
-- return value, so the code on main keeps working.
--
-- No IP address is stored. The function keeps a one-way hash of it, mixed with a
-- random value that changes every day, and deletes both after the day ends.
-- Both tables have RLS on and no policies: only the function can use them.

create table if not exists public.duel_day_salts (
  day   date primary key,
  salt  uuid not null default gen_random_uuid()
);
alter table public.duel_day_salts enable row level security;
revoke all on public.duel_day_salts from anon, authenticated;

create table if not exists public.duel_sources (
  day     date not null,
  source  text not null,
  n       int  not null,
  primary key (day, source)
);
alter table public.duel_sources enable row level security;
revoke all on public.duel_sources from anon, authenticated;

create or replace function public.record_duel_result(
  p_day date, p_tier text, p_outcome text, p_rounds int,
  p_hero_id text, p_foe_id text, p_twist_id text, p_device_id uuid
) returns boolean
language plpgsql security definer set search_path = public as $$
declare
  v_today date := (now() at time zone 'utc')::date;
  v_cap constant int := 5000;        -- everyone together, per duel day
  v_source_cap constant int := 20;   -- one internet connection, per calendar day
  v_rows int;
  v_headers json;
  v_addr inet;
  v_salt uuid;
  v_n int;
begin
  if p_day is null or p_day < v_today - 1 or p_day > v_today + 1 then return false; end if;
  if p_tier is null or p_tier not in ('easy', 'standard', 'hard') then return false; end if;
  if p_outcome is null or p_outcome not in ('won', 'lost') then return false; end if;
  if p_rounds is null or p_rounds < 1 or p_rounds > 999 then return false; end if;
  if p_hero_id is null or char_length(p_hero_id) not between 1 and 40 then return false; end if;
  if p_foe_id is null or char_length(p_foe_id) not between 1 and 40 then return false; end if;
  if p_twist_id is null or char_length(p_twist_id) > 40 then return false; end if;
  if p_device_id is null then return false; end if;

  -- The caller's address, when the request carries one.
  begin
    v_headers := nullif(current_setting('request.headers', true), '')::json;
    v_addr := trim(coalesce(v_headers ->> 'cf-connecting-ip',
                            split_part(v_headers ->> 'x-forwarded-for', ',', 1)))::inet;
  exception when others then
    v_addr := null;
  end;
  -- One IPv6 connection holds many addresses, so count its /64 block as one.
  if family(v_addr) = 6 then v_addr := network(set_masklen(v_addr, 64))::inet; end if;

  if v_addr is not null then
    delete from public.duel_sources where day < v_today;
    delete from public.duel_day_salts where day < v_today;
    insert into public.duel_day_salts (day) values (v_today) on conflict (day) do nothing;
    select salt into v_salt from public.duel_day_salts where day = v_today;

    insert into public.duel_sources as s (day, source, n)
    values (v_today, encode(sha256(convert_to(v_salt::text || host(v_addr), 'UTF8')), 'hex'), 1)
    on conflict (day, source) do update set n = s.n + 1
    returning s.n into v_n;
    if v_n > v_source_cap then return false; end if;
  end if;

  if (select count(*) from public.daily_duel_results where day = p_day) >= v_cap then
    return false;
  end if;

  -- The first result of a day stands, like the local history.
  insert into public.daily_duel_results
    (day, tier, outcome, rounds, hero_id, foe_id, twist_id, device_id)
  values (p_day, p_tier, p_outcome, p_rounds, p_hero_id, p_foe_id, p_twist_id, p_device_id)
  on conflict (day, device_id) do nothing;
  get diagnostics v_rows = row_count;
  return v_rows > 0;
end;
$$;

-- Deliberately callable by anon (see 0041): the Daily Duel works signed out.
revoke all on function public.record_duel_result(date, text, text, int, text, text, text, uuid) from public;
grant execute on function public.record_duel_result(date, text, text, int, text, text, text, uuid) to anon, authenticated;
