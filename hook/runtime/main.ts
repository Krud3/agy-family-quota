import { spawn } from "node:child_process";
import { existsSync, writeSync } from "node:fs";
import { folderPaths } from "./config.ts";
import { isPrintMode, systemReaders } from "./print-mode.ts";
import { openStore } from "./store.ts";
import { UPLOAD_MARK, upload } from "./upload.ts";
import { warningsOutput } from "./warnings.ts";

const INPUT_LIMIT_MS = 500;
const PRINT_MODE_LIMIT_MS = 5_000;

type HookInput = {
  conversationId: string;
  transcriptPath: string;
  rootConversationId?: unknown;
};

const folder = import.meta.dir;
const [subcommand, ...args] = process.argv.slice(2);
let hasAnswered = false;

switch (subcommand) {
  case "stop":
    await attempt(startUpload);
    await attempt(() => answer({ decision: "stop" }));
    break;
  case "before-turn":
    await attempt(showWarnings);
    await attempt(() => answer({}));
    break;
  case "upload":
    await attempt(runUpload);
    break;
}
process.exit(0);

async function attempt(run: () => void | Promise<void>): Promise<void> {
  try {
    await run();
  } catch {}
}

/** Prints the first answer it gets, and no other. It throws when the whole answer can't be written. */
function answer(output: object): void {
  if (hasAnswered) return;
  hasAnswered = true;
  let left = Buffer.from(JSON.stringify(output));
  while (left.length > 0) {
    const written = writeSync(1, left);
    if (written === 0) throw new Error("The answer wasn't written");
    left = left.subarray(written);
  }
}

async function startUpload(): Promise<void> {
  if (process.env[UPLOAD_MARK]) return;
  const input = await readInput();
  if (!input) return;
  const { bunfig, hook } = folderPaths(folder);
  const child = spawn(
    process.execPath,
    [
      `--config=${bunfig}`,
      "--no-env-file",
      hook,
      "upload",
      input.transcriptPath,
      input.conversationId,
    ],
    { cwd: folder, detached: true, stdio: "ignore", windowsHide: true },
  );
  child.on("error", () => {});
  child.unref();
}

async function runUpload(): Promise<void> {
  const [transcriptPath = "", conversationId = ""] = args;
  await upload({
    folder,
    transcriptPath,
    conversationId,
    env: process.env,
    platform: process.platform,
    now: () => new Date(),
  });
}

async function showWarnings(): Promise<void> {
  if (!existsSync(folderPaths(folder).state)) return;
  const store = openStore(folder);
  try {
    if (!store.hasWarnings()) return;
    const input = await readInput();
    if (!input || isSubagent(input) || (await isPrinting())) return;
    // A failed write rolls back, so a warning that nobody could read keeps waiting.
    store.transaction(() =>
      answer(warningsOutput(store.takeWarnings(new Date()))),
    );
  } finally {
    store.close();
  }
}

function isSubagent({ conversationId, rootConversationId }: HookInput) {
  return !!rootConversationId && rootConversationId !== conversationId;
}

function isPrinting(): Promise<boolean> {
  return isPrintMode({
    pid: process.ppid,
    platform: process.platform,
    readers: systemReaders,
    timeoutMs: PRINT_MODE_LIMIT_MS,
  });
}

async function readInput(): Promise<HookInput | null> {
  return Promise.race([
    readFirstInput(),
    Bun.sleep(INPUT_LIMIT_MS).then(() => null),
  ]);
}

async function readFirstInput(): Promise<HookInput | null> {
  const decoder = new TextDecoder();
  let text = "";
  // It doesn't wait for the end of stdin, which may never be closed.
  for await (const chunk of Bun.stdin.stream()) {
    text += decoder.decode(chunk, { stream: true });
    const input = parseInput(text);
    if (input) return input;
  }
  return null;
}

function parseInput(text: string): HookInput | null {
  try {
    const value: unknown = JSON.parse(text);
    return isHookInput(value) ? value : null;
  } catch {
    return null;
  }
}

function isHookInput(value: unknown): value is HookInput {
  return (
    typeof value === "object" &&
    value !== null &&
    "conversationId" in value &&
    typeof value.conversationId === "string" &&
    "transcriptPath" in value &&
    typeof value.transcriptPath === "string"
  );
}
