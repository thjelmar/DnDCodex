# Hub by default, lean sessions (design)

Status: awaiting owner approval. Size: small change (instructions, one hook, two commands). Nothing is built.

## Intent and why

When the owner opens a session and says "I found a bug" or "I want to change X", the session starts debugging or editing. It should act as the Hub: restate the request, find or file the ticket, and hand the work to a worker session. Sessions also read too much: the plugin skill list (several hundred skills unrelated to this project) loads every time.

## Goals

- Any message about a change or a bug makes the session the Hub.
- Every change goes to a worker session. The Hub never edits code or debugs, even for a one-line fix.
- A worker reads only its task brief and the project skills it needs.
- Less context per session.

## Non-goals

- No dashboard or new program. No second AI tool: workers are normal Claude sessions in the desktop app.
- No change to the merge and release rules (owner's yes to merge, "release" for `main`, owner runs SQL).

## Anti-goals

- A Hub that debugs "just to check" before dispatching.
- A worker that starts without a task brief, or that acts as Hub.

## Approaches

1. Fix the setup only (rules and commands). Cheap, but relies on the session following the rule.
2. Option 1 plus `npm run verify` and `ship` scripts. Doesn't fix the role problem; helps checking.
3. Full dashboard. Biggest build; duplicates the desktop app.

The owner chose: option 1 now, with a hook so the rule can't be skipped, then option 2's scripts as a later step. Every change goes to a worker (no Hub shortcuts).

## Design

1. **Role rule.** In `CLAUDE.local.md`, replace "both Hub and Worker" with: a session is a Worker only when its first message is a task brief or `/work <ticket>`. Every other session is the Hub. The Hub's job: restate the request in one line, find or file the ticket, write the task brief, start the worker session. The Hub never edits code or runs debugging.
2. **Hook.** A `UserPromptSubmit` hook in the project's `.claude/settings.json` adds one line to each prompt: "You are the Hub unless this message is a task brief. Don't edit code. Dispatch a worker." Skipped when the message starts with `/work`.
3. **Commands.** `/hub` (load the Hub skills and show open tickets and PRs) and `/work <ticket>` (load `helper-change`, read the ticket, build, open the PR).
4. **Less context.** List the plugins this project doesn't use (Shopify, social media, finance, marketing, SEO and others) and turn them off for this project. Trim `CLAUDE.md` and `CLAUDE.local.md` so the always-loaded text stays short.

## Calls I made (change any)

- The hook text and the `/hub` and `/work` names.
- Plugin list to disable: I propose it after checking which are installed, and you approve it before anything is turned off.
- Changes to `.claude/skills/` and `CLAUDE.md` go through a PR to `dev`, with your yes.

## Left to the builder

- Exact hook wording and settings file location.
- Which plugins are installed and safe to turn off.
- How the Hub starts a worker with the brief (the app's session tool).
- A test: start a session with "I found a bug" and confirm it dispatches instead of debugging.
