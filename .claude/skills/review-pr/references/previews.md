# Preview addresses

Cloudflare Pages builds every push. Each address keeps its own IndexedDB, so
data (and Home Screen apps) don't carry over between addresses.

| Address | Changes when | Use for |
| --- | --- | --- |
| `<hash>.dndcodex.pages.dev` | Every push | Reviewing one exact commit. The default for review. |
| `<branch, with / as ->.dndcodex.pages.dev` (for example `task-topbar-sharp`) | Never for that branch; shows its latest push | Retesting a branch after fixes. Has served a stale bundle once: reload until the change shows, or confirm on the hash address. |
| `dev.dndcodex.pages.dev` | Every merge into `dev` | The permanent Home Screen test app and the soak before release |
| `app.squonkstable.com` | Every push to `main` | The live site; the only place Google sign-in works |

## Limits of previews and the dev site

- No Supabase settings and no Google sign-in: they run local-only. Signed-in
  and sync behavior can't be checked there.
- Use the demo for player-side checks.
- Find the hash address in `gh pr checks <n>` or the PR's Cloudflare comment.
