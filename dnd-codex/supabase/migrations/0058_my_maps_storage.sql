-- 0058: "My maps" (T-231): each user's own battle map images, in a private bucket.
-- The entries (name, grid) sync through user_records (0036); only the image needs storage.
-- Path convention "<userId>/<mapId>.webp": only that user can read or write the folder.
-- Additive (a new bucket and its policies), so the code on main keeps working. Safe to re-run.
-- Run in Supabase -> SQL Editor.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('my-maps', 'my-maps', false, 20971520,
        array['image/webp', 'image/jpeg', 'image/png', 'image/gif'])
on conflict (id) do nothing;

drop policy if exists "my-maps read own" on storage.objects;
create policy "my-maps read own" on storage.objects for select to authenticated
  using (bucket_id = 'my-maps' and (storage.foldername(name))[1] = (select auth.uid())::text);

drop policy if exists "my-maps insert own" on storage.objects;
create policy "my-maps insert own" on storage.objects for insert to authenticated
  with check (bucket_id = 'my-maps' and (storage.foldername(name))[1] = (select auth.uid())::text);

drop policy if exists "my-maps update own" on storage.objects;
create policy "my-maps update own" on storage.objects for update to authenticated
  using (bucket_id = 'my-maps' and (storage.foldername(name))[1] = (select auth.uid())::text)
  with check (bucket_id = 'my-maps' and (storage.foldername(name))[1] = (select auth.uid())::text);

drop policy if exists "my-maps delete own" on storage.objects;
create policy "my-maps delete own" on storage.objects for delete to authenticated
  using (bucket_id = 'my-maps' and (storage.foldername(name))[1] = (select auth.uid())::text);
