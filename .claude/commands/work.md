---
description: Start as a Worker on one ticket. Build, test, open a PR.
argument-hint: <ticket, e.g. T-123>
---
You are a Worker on ticket $ARGUMENTS. Load `helper-change` (and `migration-handoff` if SQL is needed).

1. Read the ticket: `npm --prefix dnd-codex run tickets -- show $ARGUMENTS`.
2. Build it on `task/<slug>` from `origin/dev`, following `helper-change`.
3. Open the PR to `dev` and report with the Handoff Report format from `hub-and-spoke`.

Do only this ticket. Don't merge without the owner's yes.
