---
name: migration-handoff
description: Use whenever a Squonk's Table (D&D Codex) change needs SQL — a Supabase migration, a new table, column, function, RLS policy, or trigger. Covers the additive-only rule, file and test layout, and handing the SQL to the owner to run.
---

# Migrations and the SQL handoff

The dev site and the live site share ONE Supabase database. A migration runs
against production the moment the owner applies it, while `main` still runs the
old code.

## Hard rules

- **Additive only:** new tables, nullable columns, new functions, new policies.
  The old code on `main` must keep working. No drops, renames, or NOT NULL on
  existing columns in the same release as the code change.
- **Never run SQL yourself** against the live database: no Supabase MCP
  `apply_migration` or `execute_sql` writes, no CLI pushes. The owner runs it.
- **Paste the full SQL inline** in a code block every time you ask the owner to
  run it. Links to the file don't work for them.
- **Ask before applying, merge after applying:** the PR merges into `dev` only
  after the owner says the SQL ran.
- New `SECURITY DEFINER` functions: `revoke all ... from public, anon`
  explicitly, and grant to `authenticated` only if the app calls it. See
  `references/supabase-gotchas.md`.

## Workflow

1. Write `dnd-codex/supabase/migrations/<NNNN>_<name>.sql`, using the next free
   number on `origin/dev`.
2. Write a test in `dnd-codex/supabase/tests/<name>.sql` that runs in one
   transaction ending in `ROLLBACK`, so the owner can run it safely.
3. Open the PR against `dev` (see `helper-change`) and say in the PR and the
   report that it contains a migration.
4. **PC or helper:** stop here. The Hub takes over.
5. **Hub:** review the SQL, then paste for the owner, each in its own code block:
   the migration, then the test. Ask the owner to run them in the Supabase SQL
   Editor and say what result to expect.
6. When the owner says both ran, merge the PR (`review-pr`), and record the
   migration number and date in the ticket.
