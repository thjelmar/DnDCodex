# Proposal: add the demo and CodexDB rules to helper-change

## Target file

`.claude/skills/helper-change/SKILL.md`, the **Hard rules** section (add after
the Dexie store bullet).

## Change

Add these two bullets:

```markdown
- Demo mode (`isDemo()` in `src/lib/demo.ts`) must never touch Supabase.
- Never rename the `CodexDB` database (`src/db/db.ts`; names in
  `src/lib/demo.ts`) or any `localStorage` key. Renaming strands player data.
```

## Why

- Both rules lived only in the home PC's old `CLAUDE.local.md`. When project
  procedures moved into skills, they were dropped, and now no skill or
  `CLAUDE.md` has them.
- Breaking either rule loses or leaks player data. A demo tab that reaches
  Supabase can write sample data into the shared database that the live site
  uses. A renamed database (`dnd-codex`) or storage key makes the app open an
  empty store, so players' saved campaigns and settings seem to vanish from
  their browsers.
- The `release` skill only flags the demo and Supabase boundary for its deeper
  audit, after the change has already merged into `dev`. Nothing stops a worker
  from making the mistake in the first place.

## Net lines

+3/-0
