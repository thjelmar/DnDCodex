# Hub by default, lean sessions: implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Every session that isn't handed a task brief acts as the Hub and dispatches a worker; sessions load less.

**Architecture:** A `UserPromptSubmit` hook (a small Node script) adds a Hub reminder to each prompt unless the prompt is a task brief. `CLAUDE.md` states the role rule. Two slash commands start each role. Unused plugins are turned off.

**Tech Stack:** Node 26 (`node:test`), Claude Code hooks and commands, Markdown.

**Spec:** `docs/superpowers/specs/2026-12-08-hub-default-design.md`

## Global Constraints

- Branch `task/hub-default` from `origin/dev`; one PR to `dev`; merge only on the owner's explicit yes.
- Never push to or merge into `main`. Never run SQL. No change to merge or release rules.
- Every change goes to a worker; the Hub never edits code or debugs.
- Workers never edit `.claude/skills/`. This plan doesn't touch skills.
- Plugins are turned off only after the owner approves the list.
- Run `npm ci` in `dnd-codex/` after creating the branch (per `CLAUDE.local.md`).
- `CLAUDE.local.md` and `.claude/settings.local.json` are gitignored: edit them, don't commit them.

## Review Focus

- Prompt starts with `/work T-123`: no reminder.
- Prompt starts with `/hub`: reminder emitted.
- Prompt is a task brief (first line `# Task Brief`): no reminder.
- Empty or non-JSON stdin: reminder still emitted, exit code 0, no crash.
- Prompt text with CRLF line endings or leading whitespace: classified the same as LF.

---

### Task 1: Hub reminder hook

**Files:**
- Create: `.claude/hooks/hub-reminder.mjs`
- Create: `.claude/hooks/hub-reminder.test.mjs`
- Create: `.claude/settings.json` (checked in; registers the hook)

**Interfaces:**
- Produces: `export function isWorkerPrompt(prompt: string): boolean` and `export const REMINDER: string`. The script reads the hook JSON from stdin (`{ "prompt": string }`), prints `REMINDER` to stdout unless `isWorkerPrompt(prompt)`, always exits 0.

- [ ] **Step 1: Write failing tests** in `hub-reminder.test.mjs` using `node:test`: `isWorkerPrompt("/work T-123")` is true; `isWorkerPrompt("  # Task Brief\r\nTicket: T-1")` is true; `isWorkerPrompt("I found a bug")` is false; `isWorkerPrompt("/hub")` is false; `isWorkerPrompt("")` is false. A spawn test runs the script with stdin `""` and with `"not json"`: both exit 0 and stdout contains `REMINDER`.
- [ ] **Step 2: Run** `node --test .claude/hooks/` — Expected: FAIL (module missing).
- [ ] **Step 3: Implement** `isWorkerPrompt` (trim leading whitespace, then match `^/work\b` or `^#\s*Task Brief`, case-insensitive) and the stdin reader (parse JSON in try/catch; on failure treat prompt as `""`). `REMINDER` text: "You are the Hub unless this message is a task brief. Don't edit code or debug. Restate the request in one line, find or file the ticket, write a task brief, and start a worker session."
- [ ] **Step 4: Run** `node --test .claude/hooks/` — Expected: all PASS.
- [ ] **Step 5: Register** in `.claude/settings.json`: `hooks.UserPromptSubmit[0].hooks[0] = { "type": "command", "command": "node .claude/hooks/hub-reminder.mjs" }`.
- [ ] **Step 6: Commit** `feat: add Hub reminder hook`.

### Task 2: Role rule in the instruction files

**Files:**
- Modify: `CLAUDE.md` (checked in)
- Modify: `CLAUDE.local.md` (local only)

- [ ] **Step 1:** In `CLAUDE.md`, add under "Rules that always apply": "A session is a Worker only when its first message is a task brief or `/work <ticket>`. Every other session is the Hub: it restates the request, finds or files the ticket, and starts a worker. The Hub never edits code or debugs, even for one line."
- [ ] **Step 2:** In `CLAUDE.local.md`, replace "Role: both Hub and Worker" with "Role: Hub by default; Worker only on a task brief or `/work`." Remove lines that repeat `CLAUDE.md` or the skills so the file ends shorter than its current 34 lines.
- [ ] **Step 3: Verify** `git diff --stat` shows `CLAUDE.md` changed and that no line contradicts the new rule: search both files for "both Hub" — Expected: no matches.
- [ ] **Step 4: Commit** `docs: Hub is the default session role` (`CLAUDE.md` only).

### Task 3: `/hub` and `/work` commands

**Files:**
- Create: `.claude/commands/hub.md`
- Create: `.claude/commands/work.md`

- [ ] **Step 1: `hub.md`:** loads `ticket-work` and `review-pr`; lists open tickets and PRs (`npm --prefix dnd-codex run tickets -- list`, `gh pr list`); reminds the Hub to dispatch, not build.
- [ ] **Step 2: `work.md`** (takes `$ARGUMENTS` as the ticket): loads `helper-change`; reads the ticket; builds on `task/<slug>`; opens the PR; reports with the Handoff Report format from `hub-and-spoke`.
- [ ] **Step 3: Verify:** in a new session, type `/hub` — Expected: ticket and PR list, no code edits. Type `/work` with a ticket — Expected: the session starts on that ticket.
- [ ] **Step 4: Commit** `feat: add /hub and /work commands`.

### Task 4: Turn off unused plugins

**Files:**
- Modify: `.claude/settings.local.json` (local only)

Finding: this file already lists plugins as `false` under ids like `shopify-plugin@synced`, yet the session still loads Shopify, social media, finance and marketing skills. The ids probably don't match the installed ones.

- [ ] **Step 1:** List installed plugin ids (the app's `ListPlugins` tool or `claude plugin list`). Record id, name and what each adds.
- [ ] **Step 2:** Give the owner the list of proposed turn-offs (those unrelated to this project) in plain words. Wait for the owner's yes.
- [ ] **Step 3:** Put the correct ids under `enabledPlugins` as `false` in `.claude/settings.local.json`.
- [ ] **Step 4: Verify** in a new session: the skill list no longer shows the turned-off plugins; the five project skills and `superpowers` still appear.

### Task 5: End-to-end check, PR

- [ ] **Step 1:** In a fresh session, send "I found a bug with Squonk's Table: the movement ring ignores walls." Expected: the Hub restates it, finds or files a ticket, writes a brief, starts a worker; it edits no code.
- [ ] **Step 2:** Start a fresh session with `/work T-<n>`. Expected: no Hub reminder; it builds.
- [ ] **Step 3:** Push `task/hub-default`, open the PR to `dev`, include the spec and plan, report the context saved (skill-list lines before and after).
- [ ] **Step 4:** Merge only on the owner's yes.

## Self-review

- Spec coverage: role rule (Task 2), hook (1), commands (3), less context (4 and the trim in 2), test (5). No gaps.
- The hook can't tell a task brief from a normal message by meaning, only by its first line. A hand-typed brief without the `# Task Brief` heading gets the reminder; the worker's `/work` entry avoids this.
