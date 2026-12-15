-- 0057: library maps credited to the old site name now credit the owner's sign-off (T-227).
-- Data only. No schema change, so the code on main keeps working. Re-running it is safe:
-- once no row holds the old text, it changes nothing.
update public.battle_map_templates
   set credit = 'Original map by Tavernbreaker Targ'
 where credit = 'Original map by the D&D Codex owner';
