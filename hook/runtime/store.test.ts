import { afterEach, beforeEach, expect, test } from "bun:test";
import { existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  openStore,
  type Report,
  type Store,
  type UsageWarning,
} from "./store.ts";

const NEAR: UsageWarning = {
  group: "gemini",
  kind: "share_80",
  used: 0.214,
  share: 0.25,
};
const FAMILY: UsageWarning = {
  group: "claude_gpt",
  kind: "family_15",
  remaining: 0.149,
};
const NOW = new Date("2026-12-22T04:00:00Z");
const TRANSCRIPT = "/brain/one/transcript_full.jsonl";

const report = (id: string): Report => ({
  report_id: id,
  usage: [
    {
      model: "gemini-4-hydrogen-low",
      used_at: "2026-12-22T04:19:12Z",
      input_tokens: 18721,
      cached_tokens: 0,
      output_tokens: 210,
    },
  ],
});

const weeklyLimit = (group: "gemini" | "claude_gpt", resetsAt?: string) => ({
  group,
  window: "weekly" as const,
  remaining: 0.9,
  ...(resetsAt === undefined ? {} : { resets_at: resetsAt }),
});

let folder: string;
let opened: Store[];

beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), "agy store "));
  opened = [];
});

afterEach(() => {
  for (const store of opened) store.close();
  rmSync(folder, { recursive: true, force: true });
});

function open(): Store {
  const store = openStore(folder);
  opened.push(store);
  return store;
}

function receive(store: Store, warnings: UsageWarning[], at = NOW): void {
  const id = crypto.randomUUID();
  store.queueReport(report(id));
  store.markSent(id, warnings, at);
}

async function runAtOnce(count: number, body: string): Promise<string[]> {
  const script = join(folder, "process.ts");
  writeFileSync(
    script,
    `import { openStore } from ${JSON.stringify(import.meta.resolve("./store.ts"))};
const folder = ${JSON.stringify(folder)};
process.stdout.write("ready\\n");
for await (const _ of process.stdin) break;
${body}
process.exit(0);
`,
  );
  const children = Array.from({ length: count }, () => {
    const child = Bun.spawn([process.execPath, script], {
      stdin: "pipe",
      stdout: "pipe",
      stderr: "pipe",
    });
    return { child, reader: child.stdout.getReader() };
  });
  const decoder = new TextDecoder();
  await Promise.all(children.map(({ reader }) => reader.read()));
  for (const { child } of children) {
    child.stdin.write("go\n");
    child.stdin.end();
  }
  return Promise.all(
    children.map(async ({ child, reader }) => {
      let output = "";
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        output += decoder.decode(value, { stream: true });
      }
      const errors = await new Response(child.stderr).text();
      expect({ code: await child.exited, errors }).toEqual({
        code: 0,
        errors: "",
      });
      return output.trim();
    }),
  );
}

test("Already shown: a warning that was taken doesn't come back", () => {
  const store = open();
  expect(store.hasWarnings()).toBe(false);
  receive(store, [NEAR, FAMILY]);
  expect(store.hasWarnings()).toBe(true);

  expect(store.takeWarnings(NOW)).toEqual([NEAR, FAMILY]);

  expect(store.hasWarnings()).toBe(false);
  expect(store.takeWarnings(NOW)).toEqual([]);
  expect(open().takeWarnings(NOW)).toEqual([]);
});

test("Two conversations at once: only one process takes the warning", async () => {
  const store = open();
  for (let round = 0; round < 5; round++) {
    receive(store, [NEAR]);
    const taken = await runAtOnce(
      4,
      `const store = openStore(folder);
console.log(store.takeWarnings(new Date(${NOW.getTime()})).length);
store.close();`,
    );
    expect(taken.sort()).toEqual(["0", "0", "0", "1"]);
  }
}, 30_000);

test("The same answer twice: the warning is saved once", () => {
  const first = open();
  const second = open();
  first.queueReport(report("a"));
  expect(second.waitingReports()).toEqual([report("a")]);

  first.markSent("a", [NEAR], NOW);
  second.markSent("a", [NEAR], NOW);

  expect(first.takeWarnings(NOW)).toEqual([NEAR]);
  second.markSent("a", [NEAR], NOW);
  expect(first.takeWarnings(NOW)).toEqual([]);
});

test("The same answer twice: processes that send it at once save it once", async () => {
  const store = open();
  store.queueReport(report("a"));
  await runAtOnce(
    4,
    `const store = openStore(folder);
store.markSent("a", [${JSON.stringify(NEAR)}], new Date(${NOW.getTime()}));
store.close();`,
  );
  expect(store.takeWarnings(NOW)).toEqual([NEAR]);
}, 30_000);

test("The week ended before the next turn: the warning is dropped", () => {
  const store = open();
  store.saveWeekEnds([
    weeklyLimit("gemini", "2026-12-23T10:00:00Z"),
    weeklyLimit("claude_gpt", "2026-12-25T10:00:00Z"),
  ]);
  receive(store, [NEAR, FAMILY]);

  expect(store.takeWarnings(new Date("2026-12-23T10:00:00Z"))).toEqual([
    FAMILY,
  ]);
  expect(store.hasWarnings()).toBe(false);
});

test("The week ended before the next turn: the next week's reading doesn't extend it", () => {
  const store = open();
  store.saveWeekEnds([weeklyLimit("gemini", "2026-12-23T10:00:00Z")]);
  receive(store, [NEAR]);
  store.saveWeekEnds([weeklyLimit("gemini", "2026-12-30T10:00:00Z")]);

  expect(store.takeWarnings(new Date("2026-12-23T11:00:00Z"))).toEqual([]);
});

test("The week ended before the next turn: 7 days when no week was read", () => {
  const store = open();
  store.saveWeekEnds([
    weeklyLimit("gemini"),
    {
      group: "gemini",
      window: "5h",
      remaining: 0.5,
      resets_at: "2026-12-22T05:00:00Z",
    },
  ]);
  receive(store, [NEAR]);
  expect(store.takeWarnings(new Date("2026-12-29T03:59:59Z"))).toEqual([NEAR]);

  receive(store, [NEAR]);
  expect(store.takeWarnings(new Date("2026-12-29T04:00:00Z"))).toEqual([]);
});

test("The week ended before the next turn: a week read after the warning came counts", () => {
  const store = open();
  receive(store, [NEAR]);
  store.saveWeekEnds([weeklyLimit("gemini", "2026-12-23T10:00:00Z")]);

  expect(store.takeWarnings(new Date("2026-12-23T10:00:00Z"))).toEqual([]);
});

test("The week ended before the next turn: a reading of the next week drops a warning that came before it", () => {
  const store = open();
  receive(store, [NEAR], new Date("2026-12-21T12:00:00Z"));
  store.saveWeekEnds([weeklyLimit("gemini", "2026-12-30T10:00:00Z")]);

  expect(store.takeWarnings(new Date("2026-12-25T12:00:00Z"))).toEqual([]);
});

test("The week ended before the next turn: an old reading doesn't drop a warning of the new week", () => {
  const store = open();
  store.saveWeekEnds([weeklyLimit("gemini", "2026-12-29T10:00:00Z")]);
  receive(store, [NEAR], new Date("2026-12-22T10:00:05Z"));
  store.saveWeekEnds([weeklyLimit("gemini", "2026-12-22T10:00:00Z")]);

  expect(store.takeWarnings(new Date("2026-12-22T10:01:05Z"))).toEqual([NEAR]);
});

test("a warning that comes after the last week read ended isn't dropped", () => {
  const store = open();
  store.saveWeekEnds([weeklyLimit("gemini", "2026-12-20T10:00:00Z")]);
  receive(store, [NEAR]);

  expect(store.takeWarnings(NOW)).toEqual([NEAR]);
});

test("reports wait oldest first until they are sent", () => {
  const store = open();
  store.queueReport(report("b"));
  store.queueReport(report("a"));
  store.queueReport({ report_id: "c" });
  expect(open().waitingReports()).toEqual([
    report("b"),
    report("a"),
    { report_id: "c" },
  ]);

  store.markSent("b", [], NOW);
  expect(store.waitingReports()).toEqual([report("a"), { report_id: "c" }]);
});

test("a refused report is set aside and counted apart", () => {
  const store = open();
  store.queueReport(report("a"));
  store.queueReport(report("b"));

  store.markRefused("a", "the report was refused", NOW);

  expect(store.waitingReports()).toEqual([report("b")]);
  expect(store.status()).toEqual({
    waiting: 1,
    refused: 1,
    lastSuccess: null,
    lastError: { at: NOW, message: "the report was refused" },
  });
});

test("the status keeps the last success and the last error", () => {
  const store = open();
  expect(store.status()).toEqual({
    waiting: 0,
    refused: 0,
    lastSuccess: null,
    lastError: null,
  });

  const later = new Date("2026-12-22T05:00:00Z");
  receive(store, []);
  store.recordError("no connection", NOW);
  store.recordError("the key was refused", later);

  expect(open().status()).toEqual({
    waiting: 0,
    refused: 0,
    lastSuccess: NOW,
    lastError: { at: later, message: "the key was refused" },
  });
});

test("the installation time is saved once", () => {
  const store = open();
  expect(store.installedAt()).toBeNull();

  store.saveInstallation(NOW);
  store.saveInstallation(new Date("2026-12-25T00:00:00Z"));

  expect(open().installedAt()).toEqual(NOW);
});

test("a cursor is moved and read back", () => {
  const store = open();
  expect(store.cursor(TRANSCRIPT)).toBeNull();

  store.moveCursor(TRANSCRIPT, { size: 10, last: null });
  expect(store.cursor(TRANSCRIPT)).toEqual({ size: 10, last: null });

  const moved = {
    size: 900,
    last: { created_at: "2026-12-22T04:19:12Z", step_index: 7 },
  };
  store.moveCursor(TRANSCRIPT, moved);
  expect(open().cursor(TRANSCRIPT)).toEqual(moved);
  expect(store.cursor("/brain/two/transcript_full.jsonl")).toBeNull();
});

test("a transaction that fails leaves nothing done", () => {
  const store = open();
  expect(() =>
    store.transaction(() => {
      store.moveCursor(TRANSCRIPT, { size: 10, last: null });
      receive(store, [NEAR]);
      store.queueReport(report("a"));
      throw new Error("crash");
    }),
  ).toThrow("crash");

  expect(store.cursor(TRANSCRIPT)).toBeNull();
  expect(store.waitingReports()).toEqual([]);
  expect(store.hasWarnings()).toBe(false);
  expect(store.transaction(() => "result")).toBe("result");
});

test("processes that create the database at once lose nothing", async () => {
  await runAtOnce(
    6,
    `const store = openStore(folder);
store.saveInstallation(new Date());
for (let turn = 0; turn < 10; turn++) {
  store.transaction(() => {
    const size = (store.cursor("shared")?.size ?? 0) + 1;
    store.moveCursor("shared", { size, last: null });
    store.queueReport({ report_id: crypto.randomUUID() });
  });
}
store.close();`,
  );

  const store = open();
  expect(store.cursor("shared")?.size).toBe(60);
  expect(store.status().waiting).toBe(60);
  expect(store.installedAt()).toBeInstanceOf(Date);
}, 30_000);

test("a folder that was removed isn't created again", () => {
  const gone = join(folder, "gone");
  expect(() => openStore(gone)).toThrow();
  expect(existsSync(gone)).toBe(false);
});

test("a damaged database fails and can be deleted", () => {
  const damaged = join(folder, "state.sqlite");
  writeFileSync(damaged, "not a database, ".repeat(100));

  expect(() => openStore(folder)).toThrow();
  rmSync(damaged);
  expect(open().waitingReports()).toEqual([]);
});

test("a check keeps its warnings and clears the last error, and nothing else changes", () => {
  const store = open();
  const sent = new Date("2026-12-21T04:00:00Z");
  receive(store, [], sent);
  store.queueReport(report("waiting"));
  store.queueReport(report("refused"));
  store.markRefused("refused", "Refused", NOW);

  store.saveCheck([NEAR, FAMILY], NOW);

  expect(store.status()).toEqual({
    waiting: 1,
    refused: 1,
    lastSuccess: sent,
    lastError: null,
  });
  expect(store.takeWarnings(NOW)).toEqual([NEAR, FAMILY]);
});

test("a check isn't a report that was sent", () => {
  const store = open();

  store.saveCheck([], NOW);

  expect(store.status().lastSuccess).toBeNull();
});
