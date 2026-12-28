-- Checks for migration 0065 (campaign map upload limits). It only reads settings.
-- Run it in the Supabase SQL Editor after applying 0065. Supabase Storage enforces the
-- limits when a file is uploaded, so this checks that the settings are in place.
-- A failed check raises an exception with a message starting "FAIL:". If it ends with
-- "ALL MAP UPLOAD LIMIT CHECKS PASSED", everything held.

begin;

do $$
begin
  if not exists (
    select 1 from storage.buckets
    where id = 'battlemaps'
      and public = false
      and file_size_limit = 20971520
      and allowed_mime_types @> array['image/webp', 'image/jpeg', 'image/png', 'image/gif']
      and cardinality(allowed_mime_types) = 4
  ) then
    raise exception 'FAIL: the battlemaps bucket is missing its limits, or is public';
  end if;
end $$;

select 'ALL MAP UPLOAD LIMIT CHECKS PASSED' as result;

rollback;
