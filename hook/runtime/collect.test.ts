import { afterEach, beforeEach, expect, test } from "bun:test";
import {
  mkdirSync,
  mkdtempSync,
  rmSync,
  utimesSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { collect, hasChanges, listTranscripts } from "./collect.ts";
import {
  openStore,
  type Quota,
  type Store,
  type UsageEntry,
  type UsageWarning,
} from "./store.ts";

const INSTALLED = new Date("2026-12-22T04:00:00Z");
const BEFORE_INSTALLING = new Date("2026-12-21T20:00:00Z");
const AFTER_INSTALLING = new Date("2026-12-22T06:00:00Z");
const MAIN = "0b1f8a52-6d1e-4c7a-9a43-2f1f5f0c7d10";
const OTHER = "c4a7d3e9-18f2-4f6b-8f0e-91b6f2a4e3c8";
const GEMINI = "gemini-4-hydrogen-low";
const CLAUDE = "claude-sonnet-5-5";
const QUOTA: Quota = {
  read_at: "2026-12-22T05:00:03.120Z",
  limits: [
    {
      group: "gemini",
      window: "weekly",
      remaining: 0.998,
      resets_at: "2026-12-23T10:00:00Z",
    },
  ],
};

let root: string;
let brain: string;
let store: Store;

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "agy collect "));
  brain = join(root, "antigravity app", "brain");
  store = openStore(root);
  store.saveInstallation(INSTALLED);
});

afterEach(() => {
  store.close();
  rmSync(root, { recursive: true, force: true });
});

const transcriptOf = (conversation: string) =>
  join(
    brain,
    conversation,
    ".system_generated",
    "logs",
    "transcript_full.jsonl",
  );

function write(
  conversation: string,
  text: string,
  modifiedAt = AFTER_INSTALLING,
): void {
  const path = transcriptOf(conversation);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, text);
  utimesSync(path, modifiedAt, modifiedAt);
}

const prompt = (step: number, at: string) =>
  `${JSON.stringify({
    step_index: step,
    source: "USER_EXPLICIT",
    type: "USER_INPUT",
    status: "DONE",
    created_at: at,
    content: "Rename the función in the parser",
  })}\n`;

const reply = (
  step: number,
  at: string,
  [input, cached, output]: [number, number, number],
  changes: Record<string, unknown> = {},
) =>
  `${JSON.stringify({
    step_index: step,
    source: "MODEL",
    type: "PLANNER_RESPONSE",
    status: "DONE",
    created_at: at,
    model: GEMINI,
    input_tokens: input,
    cache_read_tokens: cached,
    output_tokens: output,
    content: "Done: “parseLine” is now “readLine”",
    tool_calls: [{ name: "view_file", args: { path: "/work/parser.ts" } }],
    ...changes,
  })}\n`;

const entry = (
  at: string,
  [input, cached, output]: [number, number, number],
  model = GEMINI,
): UsageEntry => ({
  model,
  used_at: at,
  input_tokens: input,
  cached_tokens: cached,
  output_tokens: output,
});

const transcripts = (conversation = MAIN) =>
  listTranscripts(transcriptOf(conversation), conversation);

function finish(conversation = MAIN, quota?: Quota): UsageEntry[] {
  const before = new Set(store.waitingReports().map((each) => each.report_id));
  collect(store, transcripts(conversation), quota);
  return store
    .waitingReports()
    .filter((each) => !before.has(each.report_id))
    .flatMap((each) => each.usage ?? []);
}

async function collectAtOnce(count: number): Promise<void> {
  const script = join(root, "process.ts");
  const from = (module: string) => JSON.stringify(import.meta.resolve(module));
  writeFileSync(
    script,
    `import { collect, listTranscripts } from ${from("./collect.ts")};
import { openStore } from ${from("./store.ts")};
const store = openStore(${JSON.stringify(root)});
const transcripts = listTranscripts(${JSON.stringify(transcriptOf(MAIN))}, ${JSON.stringify(MAIN)});
process.stdout.write("ready\\n");
for await (const _ of process.stdin) break;
collect(store, transcripts);
store.close();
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
  await Promise.all(children.map(({ reader }) => reader.read()));
  for (const { child } of children) {
    child.stdin.write("go\n");
    child.stdin.end();
  }
  await Promise.all(
    children.map(async ({ child }) => {
      const errors = await new Response(child.stderr).text();
      expect({ code: await child.exited, errors }).toEqual({
        code: 0,
        errors: "",
      });
    }),
  );
}

test("Two turns of one conversation: only the second turn's replies are counted", () => {
  const firstTurn =
    prompt(0, "2026-12-22T04:10:00Z") +
    reply(1, "2026-12-22T04:10:05Z", [1000, 0, 50]);
  write(MAIN, firstTurn);
  expect(hasChanges(store, transcripts())).toBe(true);
  expect(finish()).toEqual([entry("2026-12-22T04:10:05Z", [1000, 0, 50])]);
  expect(hasChanges(store, transcripts())).toBe(false);
  expect(finish()).toEqual([]);

  write(
    MAIN,
    firstTurn +
      prompt(2, "2026-12-22T04:20:00Z") +
      reply(3, "2026-12-22T04:20:05Z", [200, 900, 30]),
  );

  expect(hasChanges(store, transcripts())).toBe(true);
  expect(finish()).toEqual([entry("2026-12-22T04:20:05Z", [200, 900, 30])]);
});

test("A subagent's conversation: its replies are counted too", () => {
  write(MAIN, reply(1, "2026-12-22T04:10:05Z", [1000, 0, 50]));
  write(
    OTHER,
    reply(0, "2026-12-22T04:10:03Z", [70, 20, 5], { model: CLAUDE }),
  );

  expect(finish()).toHaveLength(2);
  expect(store.waitingReports()[0]?.usage).toEqual(
    expect.arrayContaining([
      entry("2026-12-22T04:10:05Z", [1000, 0, 50]),
      entry("2026-12-22T04:10:03Z", [70, 20, 5], CLAUDE),
    ]),
  );
});

test("An interrupted session: its replies are counted when another conversation finishes", () => {
  write(MAIN, reply(1, "2026-12-22T04:10:05Z", [1000, 0, 50]));
  finish();
  write(OTHER, reply(1, "2026-12-22T04:30:00Z", [300, 0, 10]));
  write(
    MAIN,
    reply(1, "2026-12-22T04:10:05Z", [1000, 0, 50]) +
      reply(3, "2026-12-22T05:15:00Z", [40, 1000, 2]),
  );

  const counted = finish();

  expect(counted).toHaveLength(2);
  expect(counted).toEqual(
    expect.arrayContaining([
      entry("2026-12-22T04:30:00Z", [300, 0, 10]),
      entry("2026-12-22T05:15:00Z", [40, 1000, 2]),
    ]),
  );
});

test("Two agents finish at once: each reply is counted once", async () => {
  let text = "";
  for (let round = 1; round <= 5; round++) {
    for (let step = 0; step < 400; step++) {
      text += reply(
        round * 1000 + step,
        `2026-12-22T0${3 + round}:10:00Z`,
        [3, 2, 1],
      );
    }
    write(MAIN, text);

    await collectAtOnce(4);

    expect(store.waitingReports().map(({ usage }) => usage)).toEqual(
      Array.from({ length: round }, (_, index) => [
        entry(`2026-12-22T0${4 + index}:10:00Z`, [1200, 800, 400]),
      ]),
    );
  }
}, 60_000);

test("A conversation goes back: the replies after the rewind are counted", () => {
  const kept = reply(1, "2026-12-22T04:10:00Z", [1000, 0, 50]);
  write(
    MAIN,
    kept +
      reply(3, "2026-12-22T04:11:00Z", [200, 0, 20]) +
      reply(5, "2026-12-22T04:12:00Z", [300, 0, 30]),
  );
  finish();

  write(MAIN, kept + reply(3, "2026-12-22T04:20:00Z", [7, 6, 5]));

  expect(hasChanges(store, transcripts())).toBe(true);
  expect(finish()).toEqual([entry("2026-12-22T04:20:00Z", [7, 6, 5])]);
});

test("A conversation goes back: a reply in the second of the last one counted is counted", () => {
  const kept = reply(1, "2026-12-22T04:10:00Z", [1000, 0, 50]);
  write(MAIN, kept + reply(3, "2026-12-22T04:11:00Z", [200, 0, 20]));
  finish();

  write(MAIN, kept + reply(4, "2026-12-22T04:11:00Z", [7, 6, 5]));

  expect(finish()).toEqual([entry("2026-12-22T04:11:00Z", [7, 6, 5])]);
});

test("replies made after the clock goes back are counted once", () => {
  let text = reply(1, "2026-12-22T05:30:00Z", [1000, 0, 50]);
  write(MAIN, text);
  finish();

  text += reply(3, "2026-12-22T05:25:00Z", [200, 0, 20]);
  write(MAIN, text);
  expect(finish()).toEqual([entry("2026-12-22T05:25:00Z", [200, 0, 20])]);

  text +=
    reply(5, "2026-12-22T05:26:00Z", [30, 0, 3]) +
    reply(7, "2026-12-22T05:20:00Z", [4, 0, 1]);
  write(MAIN, text);
  expect(finish()).toEqual([entry("2026-12-22T05:26:00Z", [34, 0, 4])]);

  text += reply(9, "2026-12-22T05:21:00Z", [9, 8, 7]);
  write(MAIN, text);
  expect(finish()).toEqual([entry("2026-12-22T05:21:00Z", [9, 8, 7])]);
});

test("a reply stamped far ahead doesn't silence its conversation", () => {
  const ahead =
    reply(1, "2026-12-22T04:10:00Z", [1000, 0, 50]) +
    reply(3, "2036-12-22T04:11:00Z", [200, 0, 20]);
  write(MAIN, ahead);
  expect(finish()).toHaveLength(2);

  write(MAIN, ahead + reply(5, "2026-12-22T04:12:00Z", [7, 6, 5]));

  expect(finish()).toEqual([entry("2026-12-22T04:12:00Z", [7, 6, 5])]);
});

test("a run without new replies keeps the last one counted", () => {
  let text = reply(1, "2026-12-22T04:10:00Z", [1000, 0, 50]);
  write(MAIN, text);
  finish();

  text += prompt(2, "2026-12-22T04:20:00Z");
  write(MAIN, text);
  expect(finish()).toEqual([]);

  text += reply(3, "2026-12-22T04:20:05Z", [7, 6, 5]);
  write(MAIN, text);
  expect(finish()).toEqual([entry("2026-12-22T04:20:05Z", [7, 6, 5])]);
});

test("two replies in the same second are each counted once", () => {
  const first = reply(1, "2026-12-22T04:10:00Z", [1000, 0, 50]);
  write(MAIN, first);
  finish();

  write(MAIN, first + reply(2, "2026-12-22T04:10:00Z", [7, 6, 5]));

  expect(finish()).toEqual([entry("2026-12-22T04:10:00Z", [7, 6, 5])]);
});

test("two replies with the same second and step aren't counted again", () => {
  const twins =
    reply(1, "2026-12-22T04:10:00Z", [1000, 0, 50]) +
    reply(1, "2026-12-22T04:10:00Z", [200, 0, 20]);
  write(MAIN, twins);
  expect(finish()).toEqual([entry("2026-12-22T04:10:00Z", [1200, 0, 70])]);

  write(MAIN, twins + reply(3, "2026-12-22T04:12:00Z", [7, 6, 5]));

  expect(finish()).toEqual([entry("2026-12-22T04:12:00Z", [7, 6, 5])]);
});

test("A line still being written: it is left for the next time", () => {
  const complete = reply(1, "2026-12-22T04:10:00Z", [1000, 0, 50]);
  const last = reply(2, "2026-12-22T04:10:20Z", [200, 0, 20]);
  for (const cut of [last.length - 1, 40]) {
    const conversation = `conversation-${cut}`;
    write(conversation, complete + last.slice(0, cut));
    expect(finish(conversation)).toEqual([
      entry("2026-12-22T04:10:00Z", [1000, 0, 50]),
    ]);
    expect(finish(conversation)).toEqual([]);

    write(conversation, complete + last);
    expect(finish(conversation)).toEqual([
      entry("2026-12-22T04:10:20Z", [200, 0, 20]),
    ]);
  }
});

test("A line still being written: a transcript with no complete line yet is read again", () => {
  const first = reply(1, "2026-12-22T04:10:00Z", [1000, 0, 50]);
  write(MAIN, first.slice(0, 60));
  expect(finish()).toEqual([]);
  expect(hasChanges(store, transcripts())).toBe(false);

  write(MAIN, first);

  expect(finish()).toEqual([entry("2026-12-22T04:10:00Z", [1000, 0, 50])]);
});

test("An old conversation goes on: only the new reply is counted", () => {
  const old =
    reply(1, "2026-12-21T19:59:00Z", [5000, 0, 500]) +
    reply(3, "2026-12-22T03:59:59Z", [6000, 0, 600]);
  write(MAIN, old, BEFORE_INSTALLING);
  expect(hasChanges(store, transcripts())).toBe(false);
  expect(finish()).toEqual([]);

  write(MAIN, old + prompt(4, "2026-12-22T04:30:00Z"));
  expect(finish()).toEqual([]);

  write(
    MAIN,
    old +
      prompt(4, "2026-12-22T04:30:00Z") +
      reply(5, "2026-12-22T04:30:09Z", [11, 6000, 3]),
  );
  expect(finish()).toEqual([entry("2026-12-22T04:30:09Z", [11, 6000, 3])]);
});

test("Several replies of a model: one entry an hour, with their sum and the last one's time", () => {
  write(
    MAIN,
    reply(1, "2026-12-22T04:00:00Z", [1000, 10, 1]) +
      reply(3, "2026-12-22T04:30:00Z", [200, 1000, 2]) +
      reply(5, "2026-12-22T04:59:59Z", [30, 1200, 4]) +
      reply(7, "2026-12-22T05:00:00Z", [9, 8, 7]),
  );
  write(OTHER, reply(1, "2026-12-22T04:10:00Z", [100000, 10000, 1000]));

  expect(finish()).toEqual([
    entry("2026-12-22T04:59:59Z", [101230, 12210, 1007]),
    entry("2026-12-22T05:00:00Z", [9, 8, 7]),
  ]);
});

test("Two models: the report has one entry for each", () => {
  write(
    MAIN,
    reply(1, "2026-12-22T04:10:00Z", [1000, 0, 10]) +
      reply(3, "2026-12-22T04:11:00Z", [500, 0, 20], { model: CLAUDE }) +
      reply(5, "2026-12-22T04:12:00Z", [100, 1000, 30]),
  );

  finish();

  expect(store.waitingReports()).toEqual([
    {
      report_id: expect.stringMatching(/^[0-9a-f-]{36}$/),
      usage: [
        entry("2026-12-22T04:12:00Z", [1100, 1000, 40]),
        entry("2026-12-22T04:11:00Z", [500, 0, 20], CLAUDE),
      ],
    },
  ]);
});

test("More entries than a report allows: they are split, and the quota goes in the last report", () => {
  write(
    MAIN,
    Array.from({ length: 101 }, (_, index) =>
      reply(index, "2026-12-22T04:10:00Z", [index, 0, 1], {
        model: `gemini-${index}`,
      }),
    ).join(""),
  );

  collect(store, transcripts(), QUOTA);

  const reports = store.waitingReports();
  expect(reports.map(({ usage }) => usage?.length)).toEqual([50, 50, 1]);
  expect(reports.map(({ quota }) => quota)).toEqual([
    undefined,
    undefined,
    QUOTA,
  ]);
  expect(new Set(reports.map((each) => each.report_id)).size).toBe(3);
  expect(
    new Set(reports.flatMap(({ usage }) => usage?.map(({ model }) => model)))
      .size,
  ).toBe(101);
});

test("a quota without new replies queues no report and saves when the week ends", () => {
  const warning: UsageWarning = {
    group: "gemini",
    kind: "family_15",
    remaining: 0.149,
  };
  write(MAIN, prompt(0, "2026-12-22T04:10:00Z"));

  collect(store, transcripts(), QUOTA);

  expect(store.waitingReports()).toEqual([]);
  store.queueReport({ report_id: "a" });
  store.markSent("a", [warning], new Date("2026-12-22T05:00:00Z"));
  expect(store.takeWarnings(new Date("2026-12-23T10:00:00Z"))).toEqual([]);
});

test("nothing is counted before an installation is saved", () => {
  const folder = join(root, "not installed");
  mkdirSync(folder);
  const empty = openStore(folder);
  try {
    write(MAIN, reply(1, "2026-12-22T04:10:00Z", [1, 1, 1]));
    expect(hasChanges(empty, transcripts())).toBe(false);
    collect(empty, transcripts());
    expect(empty.waitingReports()).toEqual([]);
  } finally {
    empty.close();
  }
});

test("a transcript that can't be read or is gone doesn't stop the others", () => {
  mkdirSync(transcriptOf("a-folder"), { recursive: true });
  mkdirSync(join(brain, "no-transcript"), { recursive: true });
  writeFileSync(join(brain, "a-file"), "");
  write("gone", reply(1, "2026-12-22T04:10:00Z", [9, 9, 9]));
  write(OTHER, reply(1, "2026-12-22T04:10:00Z", [1000, 0, 50]));
  const listed = transcripts();
  rmSync(join(brain, "gone"), { recursive: true });

  expect(hasChanges(store, listed)).toBe(true);
  collect(store, listed);

  expect(store.waitingReports().map(({ usage }) => usage)).toEqual([
    [entry("2026-12-22T04:10:00Z", [1000, 0, 50])],
  ]);
});

test("a line that isn't a reply the database accepts is skipped", () => {
  const at = "2026-12-22T04:10:00Z";
  const invalid: Record<string, unknown>[] = [
    { model: "" },
    { model: "m".repeat(101) },
    { model: "gemini\u0000" },
    { model: undefined },
    { created_at: "2026-12-22 04:10:00" },
    { created_at: "2026-12-22T04:10:00" },
    { created_at: "2027-02-30T04:10:00Z" },
    { created_at: "2026-12-22T25:10:00Z" },
    { created_at: 1_797_912_600 },
    { step_index: "4" },
    { step_index: 1.5 },
    { input_tokens: -1 },
    { cache_read_tokens: 1.5 },
    { cache_read_tokens: undefined },
    { output_tokens: 1_000_000_001 },
    { output_tokens: "7" },
  ];
  write(
    MAIN,
    `not json\n\nnull\n[]\n7\n${invalid
      .map((changes) => reply(4, at, [1, 1, 1], changes))
      .join("")}${reply(5, at, [1_000_000_000, 0, 2], {
      model: "😀".repeat(100),
    })}`,
  );

  expect(finish()).toEqual([
    entry(at, [1_000_000_000, 0, 2], "😀".repeat(100)),
  ]);
});

test("an hour with more tokens than an entry allows is split", () => {
  write(
    MAIN,
    reply(1, "2026-12-22T04:10:00Z", [600_000_000, 1, 1]) +
      reply(2, "2026-12-22T04:11:00Z", [600_000_000, 1, 1]) +
      reply(3, "2026-12-22T04:12:00Z", [5, 1, 1]),
  );

  expect(finish()).toEqual([
    entry("2026-12-22T04:10:00Z", [600_000_000, 1, 1]),
    entry("2026-12-22T04:12:00Z", [600_000_005, 2, 2]),
  ]);
});

test("the conversations are found with either separator, and the same transcript is counted once", () => {
  write(MAIN, reply(1, "2026-12-22T04:10:00Z", [1000, 0, 50]));
  write(OTHER, reply(1, "2026-12-22T04:20:00Z", [200, 0, 5]));
  const tail = [MAIN, ".system_generated", "logs", "transcript_full.jsonl"];
  const withSlashes = listTranscripts(`${brain}/${tail.join("/")}`, MAIN);
  const withBackslashes = listTranscripts(`${brain}\\${tail.join("\\")}`, MAIN);

  expect(withSlashes).toHaveLength(2);
  expect(withBackslashes).toEqual(withSlashes);
  collect(store, withSlashes);
  expect(hasChanges(store, withBackslashes)).toBe(false);
});

test("without the conversation's segment only the given transcript is read", () => {
  write(MAIN, reply(1, "2026-12-22T04:10:00Z", [1000, 0, 50]));
  write(OTHER, reply(1, "2026-12-22T04:20:00Z", [200, 0, 5]));

  for (const conversation of ["another-id", ""]) {
    expect(listTranscripts(transcriptOf(MAIN), conversation)).toHaveLength(1);
  }
  collect(store, listTranscripts(transcriptOf(MAIN), "another-id"));

  expect(store.waitingReports().map(({ usage }) => usage)).toEqual([
    [entry("2026-12-22T04:10:00Z", [1000, 0, 50])],
  ]);
  expect(listTranscripts(join(root, "missing.jsonl"), "another-id")).toEqual(
    [],
  );
});
