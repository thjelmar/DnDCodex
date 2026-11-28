-- Players set conditions on their own character during a live session (T-136).
-- The DM's browser stays the source of truth for combat, so this works like
-- end_my_turn (0048): the player writes the conditions on their OWN shared_combatants
-- row, and the DM's client adopts the change into its combat and pushes the token
-- overlay back to everyone. Additive: one new function, no table or column changes.
-- Run in Supabase -> SQL Editor.

create or replace function public.set_my_conditions(cid uuid, rid uuid, conds text[])
returns void language plpgsql security definer set search_path = public as $$
declare
  allowed constant text[] := array[
    'Blinded', 'Charmed', 'Concentration', 'Deafened', 'Frightened', 'Grappled',
    'Incapacitated', 'Invisible', 'Paralyzed', 'Petrified', 'Poisoned', 'Prone',
    'Restrained', 'Stunned', 'Unconscious', 'Exhaustion'
  ];
  clean text[];
begin
  -- Keep only known condition names, once each, in the standard order.
  select coalesce(array_agg(c order by array_position(allowed, c)), '{}')
    into clean
    from (select distinct c from unnest(coalesce(conds, '{}')) as c where c = any (allowed)) s;
  update public.shared_combatants
     set conditions = to_jsonb(clean), updated_at = now()
   where id = rid and campaign_id = cid and controlled_by = auth.uid()
     and public.is_member(cid, auth.uid());
  if not found then
    raise exception 'You can only change conditions on your own character.';
  end if;
end $$;
revoke all on function public.set_my_conditions(uuid, uuid, text[]) from public, anon;
grant execute on function public.set_my_conditions(uuid, uuid, text[]) to authenticated;
