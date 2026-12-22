import { afterEach, beforeEach, expect, test } from "bun:test";
import {
  appendFileSync,
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { writeConfig } from "./config.ts";
import { openStore, type Report } from "./store.ts";
import { upload } from "./upload.ts";

const INSTALLED = new Date("2026-12-01T00:00:00Z");
const NOW = new Date("2026-12-02T10:30:00.120Z");
const CONVERSATION = "0b1f8a52-6d1e-4c7a-9a43-2f1f5f0c7d10";
const WAITING: Report = { report_id: "6f0c1b52-0000-4000-8000-000000000001" };
const FAKE_AGY = `
const { appendFileSync } = require("node:fs");
appendFileSync(
  require("node:path").join(__dirname, "runs"),
  process.env.AGY_FAMILY_QUOTA_UPLOAD + "\\n",
);
const bucket = { id: "gemini-weekly", window: "weekly", remaining_fraction: 0.5 };
console.log(JSON.stringify({ command: { data: { groups: [{ buckets: [bucket] }] } } }));
`;

let root: string;
let folder: string;
let transcriptPath: string;
let received: Report[];
let server: Bun.Server<undefined>;

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "agy upload "));
  folder = join(root, "agy-family-quota");
  transcriptPath = join(
    root,
    "brain",
    CONVERSATION,
    ".system_generated",
    "logs",
    "transcript_full.jsonl",
  );
  mkdirSync(folder);
  mkdirSync(dirname(transcriptPath), { recursive: true });
  received = [];
  server = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    async fetch(request) {
      const { report }: { report: Report } = JSON.parse(await request.text());
      received.push(report);
      return Response.json({ warnings: [] });
    },
  });
});

afterEach(async () => {
  await server.stop(true);
  rmSync(root, {
    recursive: true,
    force: true,
    maxRetries: 10,
    retryDelay: 200,
  });
});

function configure(agyPath: string | null = null): void {
  writeConfig(folder, {
    url: `http://127.0.0.1:${server.port}`,
    publishable_key: "sb_publishable_of_the_test",
    device_key: "device-key-of-the-test",
    agy_path: agyPath,
  });
}

function install(waiting: Report[] = []): void {
  const store = openStore(folder);
  store.saveInstallation(INSTALLED);
  for (const report of waiting) store.queueReport(report);
  store.close();
}

function fakeAgy() {
  const bin = join(root, "saved bin");
  mkdirSync(bin);
  const script = join(bin, "fake.cjs");
  writeFileSync(script, FAKE_AGY);
  const windows = process.platform === "win32";
  const path = join(bin, windows ? "agy.cmd" : "agy");
  writeFileSync(
    path,
    windows
      ? `@"${process.execPath}" "${script}" %*\r\n`
      : `#!/bin/sh\nexec '${process.execPath}' '${script}' "$@"\n`,
  );
  chmodSync(path, 0o755);
  return { path, runs: join(bin, "runs") };
}

function addReply(step: number, at: string, output: number): void {
  appendFileSync(
    transcriptPath,
    `${JSON.stringify({
      step_index: step,
      type: "PLANNER_RESPONSE",
      created_at: at,
      model: "gemini-4-hydrogen-low",
      input_tokens: 100,
      cache_read_tokens: 20,
      output_tokens: output,
    })}\n`,
  );
}

function run(waitMs?: number): Promise<void> {
  const env = Object.fromEntries(
    Object.entries(process.env).filter(
      ([name]) => name.toUpperCase() !== "PATH",
    ),
  );
  return upload({
    folder,
    transcriptPath,
    conversationId: CONVERSATION,
    env: { ...env, PATH: join(root, "empty") },
    platform: process.platform,
    now: () => NOW,
    waitMs,
  });
}

test("the last reply is counted when it is written a second after the agent stops", async () => {
  configure();
  install();
  addReply(1, "2026-12-02T10:00:01Z", 5);

  const running = run();
  await Bun.sleep(1_000);
  addReply(2, "2026-12-02T10:00:03Z", 7);
  await running;

  expect(received).toHaveLength(1);
  expect(received[0]?.usage).toEqual([
    {
      model: "gemini-4-hydrogen-low",
      used_at: "2026-12-02T10:00:03Z",
      input_tokens: 200,
      cached_tokens: 40,
      output_tokens: 12,
    },
  ]);
}, 30_000);

test("the quota comes from the saved agy, which is told that it runs inside an upload", async () => {
  const agy = fakeAgy();
  configure(agy.path);
  install();
  addReply(1, "2026-12-02T10:00:01Z", 5);

  await run(0);

  expect(received.map(({ quota }) => quota)).toEqual([
    {
      read_at: "2026-12-02T10:30:00.120Z",
      limits: [{ group: "gemini", window: "weekly", remaining: 0.5 }],
    },
  ]);
  expect(readFileSync(agy.runs, "utf8")).toBe("1\n");
}, 30_000);

test("with nothing new and no report waiting, agy doesn't run and nothing is sent", async () => {
  const agy = fakeAgy();
  configure(agy.path);
  install();

  await run(0);

  expect(received).toEqual([]);
  expect(existsSync(agy.runs)).toBe(false);
});

test("a waiting report is sent when there is nothing new", async () => {
  configure();
  install([WAITING]);

  await run(0);

  expect(received).toEqual([WAITING]);
});

test("without the project's data nothing is lost: the replies are sent once it is back", async () => {
  install();
  addReply(1, "2026-12-02T10:00:01Z", 5);

  await run(0);
  expect(received).toEqual([]);

  configure();
  await run(0);
  expect(received.map(({ usage }) => usage?.[0]?.output_tokens)).toEqual([5]);
});

test("without a database it creates none and sends nothing", async () => {
  configure();
  addReply(1, "2026-12-02T10:00:01Z", 5);

  await run(0);

  expect(received).toEqual([]);
  expect(existsSync(join(folder, "state.sqlite"))).toBe(false);
});
