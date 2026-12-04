# What's New entries

File: `dnd-codex/src/data/changelog.ts`, the `CHANGELOG` array, newest first.

```ts
{
  date: 'YYYY-MM-DD',          // the release date
  title: 'Short headline',     // what this release is about, for players
  changes: [
    { kind: 'new', text: '…' },       // kind: 'new' | 'improved' | 'fixed'
  ],
},
```

## Rules

- One entry per release, one `changes` item per visible change.
- Write for players, not developers: what they'll notice and why it helps.
  No ticket numbers, file names, or jargon.
- Skip changes a player would never notice: dev tooling, infrastructure,
  security hardening with no visible effect, docs, migrations with no new
  feature.
- If nothing in the release is visible, add no entry and say so in the report.

## Example (2026-12-02)

```ts
{
  date: '2026-12-02',
  title: 'Keeping your campaigns safe',
  changes: [
    { kind: 'new', text: 'The app now asks your browser to keep your campaigns in protected storage, so the browser is less likely to clear them to free up space.' },
    { kind: 'improved', text: "Links in campaigns now open only if they are web addresses. A link that isn't one is shown as blocked, and you can edit it to fix it." },
  ],
},
```
