-- 0065: size and file-type limits on the campaign map bucket (T-300).
-- Run in Supabase -> SQL Editor. Safe to re-run.
--
-- The same limits as the "My maps" bucket (0058): 20 MB per file, pictures only.
-- They apply to new uploads. Files already stored stay as they are and still load,
-- so the code on main keeps working.

update storage.buckets
set file_size_limit = 20971520,
    allowed_mime_types = array['image/webp', 'image/jpeg', 'image/png', 'image/gif']
where id = 'battlemaps';
