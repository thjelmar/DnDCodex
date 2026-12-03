-- Security audit 2, findings N4 and N5 (both Low). Additive: two functions are
-- replaced with the same signatures, and one trigger is added. No app code changes.
-- Run in Supabase -> SQL Editor. Verify with supabase/tests/template_rpcs_shares_rls.sql.

-- N4 -------------------------------------------------------------------------
-- place_scene_template checked membership in the campaign the CALLER passes,
-- but its upsert branch updated any row the caller created, in any campaign. A
-- player removed from campaign X could still move their old templates in X by
-- passing a campaign they still belong to. remove_scene_template checked only
-- created_by, so a removed player could also delete their old templates.
-- Now an update only touches a row in the campaign the caller is a member of,
-- and a removal needs current membership (or ownership) of the row's campaign.

create or replace function public.place_scene_template(
  cid uuid, tid uuid, tshape text, col real, trow real, tsize_ft real, tdir real, tcolor text, tlabel text
) returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_member(cid, auth.uid()) then
    raise exception 'Not a member of this campaign.';
  end if;
  if tshape not in ('circle', 'cone', 'line') then
    raise exception 'Invalid template shape.';
  end if;
  insert into public.shared_scene_templates
      (id, campaign_id, shape, cell_col, cell_row, size_ft, dir, color, label, created_by)
  values (tid, cid, tshape, col, trow, tsize_ft, tdir, tcolor, tlabel, auth.uid())
  on conflict (id) do update
     set cell_col = excluded.cell_col,
         cell_row = excluded.cell_row,
         size_ft  = excluded.size_ft,
         dir      = excluded.dir,
         color    = excluded.color,
         label    = excluded.label
   where public.shared_scene_templates.created_by = auth.uid()
     -- N4: the existing row must be in the campaign whose membership was checked.
     and public.shared_scene_templates.campaign_id = cid;
end $$;
revoke all on function public.place_scene_template(uuid, uuid, text, real, real, real, real, text, text) from public, anon;
grant execute on function public.place_scene_template(uuid, uuid, text, real, real, real, real, text, text) to authenticated;

create or replace function public.remove_scene_template(tid uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  delete from public.shared_scene_templates
   where id = tid
     and (
       -- N4: the placer must still be a member of the template's campaign.
       (created_by = auth.uid() and public.is_member(campaign_id, auth.uid()))
       or public.is_owner(campaign_id, auth.uid())
     );
  if not found then
    raise exception 'You can only remove a template you placed.';
  end if;
end $$;
revoke all on function public.remove_scene_template(uuid) from public, anon;
grant execute on function public.remove_scene_template(uuid) to authenticated;

-- N5 -------------------------------------------------------------------------
-- The "shares update" policy lets the recipient update their row, and its
-- WITH CHECK only pins to_user. A recipient could rewrite from_user (or move the
-- share to another campaign). The app no longer reads or writes public.shares,
-- so the table and its policies stay; this trigger keeps the sender, recipient,
-- campaign, and creation time fixed on every update. A WITH CHECK clause can't
-- compare against the old row, so a trigger is the smallest safe fix.

create or replace function public.shares_keep_identity()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.from_user   is distinct from old.from_user
  or new.to_user     is distinct from old.to_user
  or new.campaign_id is distinct from old.campaign_id
  or new.created_at  is distinct from old.created_at then
    raise exception 'A share''s sender, recipient, campaign, and creation time can''t change.'
      using errcode = '42501';
  end if;
  return new;
end $$;
revoke all on function public.shares_keep_identity() from public, anon, authenticated;

drop trigger if exists shares_keep_identity on public.shares;
create trigger shares_keep_identity
  before update on public.shares
  for each row execute function public.shares_keep_identity();
