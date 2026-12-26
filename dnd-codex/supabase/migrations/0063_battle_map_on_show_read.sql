-- Players read only the battle map that is on show; the campaign owner keeps reading every
-- map in their campaign. Replaces two read policies. No table or data changes, and the app
-- already on `main` keeps working, so this is safe to run at any time.

-- Map pictures in Storage (bucket `battlemaps`, path "<campaignId>/<imageId>.webp").
-- "On show" is the path on the campaign's shared_scenes row, which only the owner can write.
-- `objects.name` is spelled out because shared_scenes has its own `name` column.
drop policy if exists "battlemaps read for members" on storage.objects;
create policy "battlemaps read for members" on storage.objects for select to authenticated
  using (
    bucket_id = 'battlemaps'
    and (
      public.is_owner(((storage.foldername(objects.name))[1])::uuid, (select auth.uid()))
      or exists (
        select 1 from public.shared_scenes s
        where s.campaign_id = ((storage.foldername(objects.name))[1])::uuid
          and s.map_path = objects.name
          and public.is_member(s.campaign_id, (select auth.uid()))
      )
    )
  );

-- The older table of map pictures (migration 0015). The owner's "shared_scene_maps owner"
-- policy still gives them full access.
drop policy if exists "shared_scene_maps read" on public.shared_scene_maps;
create policy "shared_scene_maps read" on public.shared_scene_maps for select to authenticated
  using (
    exists (
      select 1 from public.shared_scenes s
      where s.campaign_id = shared_scene_maps.campaign_id
        and s.map_image_id = shared_scene_maps.id
        and public.is_member(s.campaign_id, (select auth.uid()))
    )
  );
