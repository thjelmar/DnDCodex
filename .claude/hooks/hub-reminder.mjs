// UserPromptSubmit hook: remind the session it is the Hub unless the message
// is a task brief or a /work command. Always exits 0.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

export const REMINDER =
  "You are the Hub unless this message is a task brief. Don't edit code or debug. " +
  "Restate the request in one line, find or file the ticket, write a task brief, " +
  "and start a worker session.";

export function isWorkerPrompt(prompt) {
  const text = String(prompt ?? "").trimStart();
  return /^\/work\b/i.test(text) || /^#\s*task brief\b/i.test(text);
}

function readPrompt() {
  try {
    return JSON.parse(readFileSync(0, "utf8")).prompt ?? "";
  } catch {
    return "";
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  if (!isWorkerPrompt(readPrompt())) process.stdout.write(REMINDER);
  process.exit(0);
}
