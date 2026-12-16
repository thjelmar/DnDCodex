-- Access checks for migration 0058 (the private "my-maps" bucket). Safe to run anywhere:
-- everything happens in one transaction that ends in ROLLBACK, so nothing is kept.
-- Run it in the Supabase SQL Editor after applying 0058, or against the local stack:
--   docker exec -i supabase_db_dnd-codex psql -U postgres -v ON_ERROR_STOP=1 < supabase/tests/my_maps_rls.sql
-- A failed check raises an exception with a message starting "FAIL:". If it ends with
-- "ALL MY MAPS RLS CHECKS PASSED", everything held.
--
-- Cast: A owns a map image, S is someone else.

begin;

do $$
declare
  a uuid := 'a0000000-0000-0000-0000-00000000000a';
  s uuid := 'd0000000-0000-0000-0000-00000000000d';
  file text := 'a0000000-0000-0000-0000-00000000000a/map.webp';
  n int;
begin
  if not exists (select 1 from storage.buckets where id = 'my-maps' and public = false) then
    raise exception 'FAIL: the my-maps bucket is missing or public';
  end if;

  -- A uploads into their own folder.
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
  insert into storage.objects (bucket_id, name) values ('my-maps', file);
  select count(*) into n from storage.objects where bucket_id = 'my-maps' and name = file;
  if n <> 1 then raise exception 'FAIL: the owner cannot read their own map'; end if;
  update storage.objects set metadata = '{}' where bucket_id = 'my-maps' and name = file;
  get diagnostics n = row_count;
  if n <> 1 then raise exception 'FAIL: the owner cannot replace their own map'; end if;

  -- S sees nothing, changes nothing, and cannot write into A's folder.
  perform set_config('request.jwt.claims', json_build_object('sub', s, 'role', 'authenticated')::text, true);
  select count(*) into n from storage.objects where bucket_id = 'my-maps' and name = file;
  if n <> 0 then raise exception 'FAIL: another user can read the map'; end if;
  update storage.objects set metadata = '{}' where bucket_id = 'my-maps' and name = file;
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'FAIL: another user can change the map'; end if;
  begin
    insert into storage.objects (bucket_id, name) values ('my-maps', 'a0000000-0000-0000-0000-00000000000a/other.webp');
    raise exception 'FAIL: another user can write into the owner''s folder';
  exception when insufficient_privilege then null;
  end;

  -- Signed out: nothing.
  perform set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
  perform set_config('role', 'anon', true);
  select count(*) into n from storage.objects where bucket_id = 'my-maps';
  if n <> 0 then raise exception 'FAIL: a signed-out visitor can see maps'; end if;

  perform set_config('role', 'postgres', true);
end $$;

select 'ALL MY MAPS RLS CHECKS PASSED' as result;

rollback;
