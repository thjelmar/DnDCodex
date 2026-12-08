import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { isWorkerPrompt, REMINDER } from "./hub-reminder.mjs";

test("/work is a worker prompt", () => {
  assert.equal(isWorkerPrompt("/work T-123"), true);
});
test("task brief heading is a worker prompt, with CRLF and leading space", () => {
  assert.equal(isWorkerPrompt("  # Task Brief\r\nTicket: T-1"), true);
});
test("a bug report is not a worker prompt", () => {
  assert.equal(isWorkerPrompt("I found a bug"), false);
});
test("/hub is not a worker prompt", () => {
  assert.equal(isWorkerPrompt("/hub"), false);
});
test("empty prompt is not a worker prompt", () => {
  assert.equal(isWorkerPrompt(""), false);
});

const run = (input) =>
  spawnSync("node", [new URL("./hub-reminder.mjs", import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1")], { input, encoding: "utf8" });

test("script prints the reminder and exits 0 for empty and non-JSON stdin", () => {
  for (const input of ["", "not json"]) {
    const r = run(input);
    assert.equal(r.status, 0);
    assert.ok(r.stdout.includes(REMINDER));
  }
});
test("script prints nothing for /work", () => {
  const r = run(JSON.stringify({ prompt: "/work T-9" }));
  assert.equal(r.status, 0);
  assert.equal(r.stdout, "");
});
test("script prints the reminder for a bug report", () => {
  const r = run(JSON.stringify({ prompt: "I found a bug with Squonk's Table" }));
  assert.ok(r.stdout.includes(REMINDER));
});
