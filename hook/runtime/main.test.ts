import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  expect,
  test,
} from "bun:test";
import { spawn } from "node:child_process";
import { once } from "node:events";
import {
  appendFileSync,
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, dirname, join } from "node:path";
import { text } from "node:stream/consumers";
import { bundleHook } from "../setup/bundle.ts";
import { hookCommand } from "../setup/command.ts";
import { writeConfig } from "./config.ts";
import { isPrintMode, systemReaders } from "./print-mode.ts";
import { openStore } from "./store.ts";

const IS_WINDOWS = process.platform === "win32";
const TEST_LIMIT_MS = 60_000;
const BACKGROUND_LIMIT_MS = 30_000;
const INSTALLED = new Date("2026-12-01T00:00:00Z");
const MAIN = "0b1f8a52-6d1e-4c7a-9a43-2f1f5f0c7d10";
const SUBAGENT = "c4a7d3e9-18f2-4f6b-8f0e-91b6f2a4e3c8";
const HOME_NAME = "zacarias-home";
const UPLOAD_MARK = "AGY_FAMILY_QUOTA_UPLOAD";
const LETS_STOP = '{"decision":"stop"}';
const NEAR = {
  group: "gemini",
  kind: "share_80",
  used: 0.214,
  share: 0.25,
} as const;
const NEAR_SHOWN =
  '{"injectSteps":[{"errorMessage":{"userMessage":"agy-family-quota: you have passed 80% of your Gemini share this week: 21% used of your 25%."}}]}';
const FAKE_AGY = `
const bucket = {
  id: "gemini-weekly",
  window: "weekly",
  remaining_fraction: 0.998,
  reset_time: "2026-12-08T04:17:18Z",
};
console.log(JSON.stringify({ command: { data: { groups: [{ buckets: [bucket] }] } } }));
`;
const LAUNCHER = `
const { spawnSync } = require("node:child_process");
const [file, args] = JSON.parse(process.env.LAUNCH);
const { status } = spawnSync(file, args, { stdio: "inherit", windowsVerbatimArguments: true });
process.exitCode = status ?? 1;
`;

type Run = {
  input?: string;
  keepsStdinOpen?: boolean;
  closesStdout?: boolean;
  cwd?: string;
  env?: Record<string, string>;
  under?: { agy: string; args: string[] };
};

let bundled: string;
let root: string;
let home: string;
let folder: string;
let processes: string;
let bin: string;
let servers: Bun.Server<undefined>[];

beforeAll(async () => {
  bundled = mkdtempSync(join(tmpdir(), "agy bundled "));
  await bundleHook(bundled);
}, TEST_LIMIT_MS);

afterAll(() => {
  rmSync(bundled, { recursive: true, force: true });
});

beforeEach(() => {
  root = realpathSync(mkdtempSync(join(tmpdir(), "agy main ")));
  home = join(root, HOME_NAME);
  folder = join(home, "my settings", "agy-family-quota");
  processes = join(root, "processes");
  bin = join(root, "bin");
  servers = [];
  mkdirSync(folder, { recursive: true });
  mkdirSync(bin);
  writeFakeAgy();
  copyFileSync(join(bundled, "hook.js"), join(folder, "hook.js"));
  const recorder = join(root, "recorder.cjs");
  writeFileSync(
    recorder,
    `require("node:fs").appendFileSync(${JSON.stringify(processes)}, process.argv[2] + " " + process.pid + "\\n");`,
  );
  writeFileSync(
    join(folder, "bunfig.toml"),
    `preload = [${JSON.stringify(recorder)}]\n`,
  );
});

afterEach(async () => {
  try {
    await until(() => started().every(({ pid }) => !isRunning(pid)));
  } finally {
    for (const { pid } of started()) kill(pid);
    for (const server of servers) await server.stop(true);
    rmSync(root, {
      recursive: true,
      force: true,
      maxRetries: 10,
      retryDelay: 200,
    });
  }
}, TEST_LIMIT_MS);

function writeFakeAgy(): void {
  const script = join(bin, "fake.cjs");
  writeFileSync(script, FAKE_AGY);
  if (IS_WINDOWS) {
    writeFileSync(
      join(bin, "agy.cmd"),
      `@"${process.execPath}" "${script}" %*\r\n`,
    );
    return;
  }
  writeFileSync(
    join(bin, "agy"),
    `#!/bin/sh\nexec '${process.execPath}' '${script}' "$@"\n`,
    { mode: 0o755 },
  );
}

function serve(warnings: unknown[] = [], delayMs = 0) {
  const received: { raw: string; body: unknown }[] = [];
  const server = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    idleTimeout: 60,
    async fetch(request) {
      const body = await request.text();
      const headers = [...request.headers].map((header) => header.join(": "));
      received.push({
        raw: [request.method, request.url, ...headers, body].join("\n"),
        body: JSON.parse(body),
      });
      await Bun.sleep(delayMs);
      return Response.json({ warnings });
    },
  });
  servers.push(server);
  return { url: `http://127.0.0.1:${server.port}`, received };
}

function install(url = "http://127.0.0.1:9"): void {
  writeConfig(folder, {
    url,
    publishable_key: "sb_publishable_of_the_test",
    device_key: "device-key-of-the-test",
    agy_path: null,
  });
  withStore((store) => store.saveInstallation(INSTALLED));
}

function withStore<T>(use: (store: ReturnType<typeof openStore>) => T): T {
  const store = openStore(folder);
  try {
    return use(store);
  } finally {
    store.close();
  }
}

function leaveWarning(): void {
  const report_id = crypto.randomUUID();
  withStore((store) => {
    store.queueReport({ report_id });
    store.markSent(report_id, [NEAR], new Date());
  });
}

const transcriptOf = (conversation: string) =>
  join(
    home,
    ".gemini",
    "antigravity-cli",
    "brain",
    conversation,
    ".system_generated",
    "logs",
    "transcript_full.jsonl",
  );

function write(...lines: object[]): void {
  const path = transcriptOf(MAIN);
  mkdirSync(dirname(path), { recursive: true });
  for (const line of lines) appendFileSync(path, `${JSON.stringify(line)}\n`);
}

const reply = (step: number, extra: object = {}) => ({
  step_index: step,
  source: "MODEL",
  type: "PLANNER_RESPONSE",
  status: "DONE",
  created_at: `2026-12-02T10:00:0${step}Z`,
  model: "gemini-4-hydrogen-low",
  input_tokens: 18721,
  cache_read_tokens: 300,
  output_tokens: 210,
  ...extra,
});

const hookInput = (conversationId = MAIN, rootConversationId = MAIN) =>
  JSON.stringify({
    conversationId,
    rootConversationId,
    transcriptPath: transcriptOf(conversationId),
  });

async function run(
  subcommand: "stop" | "before-turn",
  {
    input,
    keepsStdinOpen = false,
    closesStdout = false,
    cwd = root,
    env = {},
    under,
  }: Run = {},
) {
  const line = hookCommand({
    platform: process.platform,
    bunPath: process.execPath,
    folder,
    subcommand,
  });
  const shell: [string, string[]] = IS_WINDOWS
    ? [process.env.ComSpec ?? "cmd.exe", ["/d", "/s", "/c", `"${line}"`]]
    : ["/bin/sh", ["-c", line]];
  const [file, args] = under ? [under.agy, under.args] : shell;
  const inherited = Object.entries(process.env).filter(
    ([name]) => name.toUpperCase() !== "PATH" && name !== UPLOAD_MARK,
  );
  const start = performance.now();
  const child = spawn(file, args, {
    cwd,
    env: {
      ...Object.fromEntries(inherited),
      PATH: [bin, process.env.PATH].join(delimiter),
      HOME: home,
      LAUNCH: JSON.stringify(shell),
      ...env,
    },
    detached: !IS_WINDOWS,
    windowsHide: true,
    windowsVerbatimArguments: !under,
  });
  child.stdin.on("error", () => {});
  if (closesStdout) {
    child.stdout.destroy();
    await once(child.stdout, "close");
  }
  if (input !== undefined) child.stdin.write(input);
  if (!keepsStdinOpen) child.stdin.end();
  const [stdout, stderr, [code]] = await Promise.all([
    closesStdout ? "" : text(child.stdout),
    text(child.stderr),
    once(child, "exit"),
  ]);
  const ms = performance.now() - start;
  child.stdin.destroy();
  return { stdout, stderr, code, ms, group: child.pid ?? 0 };
}

const answers = (stdout: string) => ({ stdout, stderr: "", code: 0 });

function agyApp() {
  const path = join(root, IS_WINDOWS ? "agy.exe" : "agy");
  if (!existsSync(path)) {
    if (IS_WINDOWS) copyFileSync(process.execPath, path);
    else symlinkSync(process.execPath, path);
  }
  const launcher = join(root, "launcher.cjs");
  const settings = join(root, "launcher.toml");
  writeFileSync(launcher, LAUNCHER);
  writeFileSync(settings, "");
  return (...args: string[]) => ({
    agy: path,
    args: [`--config=${settings}`, "--no-env-file", launcher, ...args],
  });
}

function started(): { subcommand: string; pid: number }[] {
  if (!existsSync(processes)) return [];
  return readFileSync(processes, "utf8")
    .split("\n")
    .filter(Boolean)
    .map((line) => {
      const [subcommand = "", pid] = line.split(" ");
      return { subcommand, pid: Number(pid) };
    });
}

const uploads = () =>
  started().filter(({ subcommand }) => subcommand === "upload");

function isRunning(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

function kill(pid: number): void {
  try {
    process.kill(pid, "SIGKILL");
  } catch {}
}

async function until(done: () => boolean): Promise<void> {
  const limit = performance.now() + BACKGROUND_LIMIT_MS;
  while (!done()) {
    if (performance.now() > limit) throw new Error("It took too long");
    await Bun.sleep(25);
  }
}

const uploadEnded = () =>
  until(
    () => uploads().length > 0 && uploads().every(({ pid }) => !isRunning(pid)),
  );

test(
  "A conversation with private content: only the usage and the quota are sent",
  async () => {
    const database = serve();
    install(database.url);
    const project = join(home, "secret-project");
    mkdirSync(project);
    write(
      {
        step_index: 1,
        source: "USER_EXPLICIT",
        type: "USER_INPUT",
        created_at: "2026-12-02T10:00:01Z",
        content: "secret-prompt",
      },
      reply(2, {
        content: "secret-reply",
        thinking: "secret-thought",
        tool_calls: [
          {
            name: "secret-tool",
            args: {
              path: join(project, "secret-file.ts"),
              text: "secret-text",
            },
          },
        ],
      }),
      {
        step_index: 3,
        type: "VIEW_FILE",
        created_at: "2026-12-02T10:00:03Z",
        content: "secret-result",
      },
      reply(4, { content: "secret-ending" }),
    );

    await run("stop", { input: hookInput(), cwd: project });
    await uploadEnded();

    expect(database.received.map(({ body }) => body)).toEqual([
      {
        device_key: "device-key-of-the-test",
        report: {
          report_id: expect.stringMatching(
            /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/,
          ),
          usage: [
            {
              model: "gemini-4-hydrogen-low",
              used_at: "2026-12-02T10:00:04Z",
              input_tokens: 37442,
              cached_tokens: 600,
              output_tokens: 420,
            },
          ],
          quota: {
            read_at: expect.stringMatching(/^\d{4}-\d{2}-\d{2}T[\d:.]+Z$/),
            limits: [
              {
                group: "gemini",
                window: "weekly",
                remaining: 0.998,
                resets_at: "2026-12-08T04:17:18Z",
              },
            ],
          },
        },
      },
    ]);
    const sent = database.received.map(({ raw }) => raw).join("\n");
    for (const hidden of ["secret", HOME_NAME, "brain", MAIN]) {
      expect(sent).not.toContain(hidden);
    }
  },
  TEST_LIMIT_MS,
);

test(
  "A slow connection: the hook answers within 1 second, and the report arrives even if the session closes",
  async () => {
    const database = serve([], 10_000);
    install(database.url);
    write(reply(1));
    await run("before-turn");

    const { ms, group, ...answer } = await run("stop", { input: hookInput() });
    if (!IS_WINDOWS) kill(-group);

    expect(answer).toEqual(answers(LETS_STOP));
    expect(ms).toBeLessThan(1_000);
    expect(database.received).toEqual([]);
    await uploadEnded();
    expect(database.received).toHaveLength(1);
    expect(withStore((store) => store.status())).toEqual({
      waiting: 0,
      refused: 0,
      lastSuccess: expect.any(Date),
      lastError: null,
    });
  },
  TEST_LIMIT_MS,
);

const NOT_UNDERSTOOD: [string, Run][] = [
  ["nothing", { input: "" }],
  ["text", { input: "not JSON" }],
  ["null", { input: "null" }],
  ["a list", { input: "[]" }],
  [
    "fields of another type",
    {
      input: '{"conversationId":1,"transcriptPath":{},"rootConversationId":[]}',
    },
  ],
  [
    "an input that never ends",
    { input: '{"conversationId":', keepsStdinOpen: true },
  ],
];

test(
  "Something unexpected: input the hook doesn't understand when the agent finishes starts no upload",
  async () => {
    install();

    for (const [name, options] of NOT_UNDERSTOOD) {
      const { stdout, stderr, code, ms } = await run("stop", options);
      expect({ name, stdout, stderr, code }).toEqual({
        name,
        ...answers(LETS_STOP),
      });
      expect(ms).toBeLessThan(5_000);
    }
    await run("stop", { input: hookInput() });
    await uploadEnded();

    expect(uploads()).toHaveLength(1);
  },
  TEST_LIMIT_MS,
);

test.each(NOT_UNDERSTOOD)(
  "Something unexpected: the hook gets %s before a turn, and the warning keeps waiting",
  async (_, options) => {
    install();
    leaveWarning();

    const { ms, group: _group, ...answer } = await run("before-turn", options);

    expect(answer).toEqual(answers("{}"));
    expect(ms).toBeLessThan(5_000);
    expect(withStore((store) => store.hasWarnings())).toBe(true);
  },
  TEST_LIMIT_MS,
);

test(
  "Something unexpected: an input that is complete but never closed is still used",
  async () => {
    const database = serve();
    install(database.url);
    write(reply(1));

    const answer = await run("stop", {
      input: hookInput(),
      keepsStdinOpen: true,
    });
    await uploadEnded();

    expect(answer).toMatchObject(answers(LETS_STOP));
    expect(database.received).toHaveLength(1);
  },
  TEST_LIMIT_MS,
);

test.each(["state.sqlite", "config.json"])(
  "Something unexpected: %s is damaged",
  async (file) => {
    install();
    write(reply(1));
    writeFileSync(join(folder, file), "damaged ".repeat(1_000));

    const stop = await run("stop", { input: hookInput() });
    const beforeTurn = await run("before-turn", { input: hookInput() });
    await uploadEnded();

    expect(stop).toMatchObject(answers(LETS_STOP));
    expect(beforeTurn).toMatchObject(answers("{}"));
  },
  TEST_LIMIT_MS,
);

test(
  "Something unexpected: the hook's data is missing, and it creates none",
  async () => {
    const files = readdirSync(folder).toSorted();
    write(reply(1));

    const beforeTurn = await run("before-turn", { input: hookInput() });
    const stop = await run("stop", { input: hookInput() });
    await uploadEnded();

    expect(beforeTurn).toMatchObject(answers("{}"));
    expect(stop).toMatchObject(answers(LETS_STOP));
    expect(readdirSync(folder).toSorted()).toEqual(files);
  },
  TEST_LIMIT_MS,
);

test(
  "A project with its own Bun settings: its script doesn't run and its variables aren't read",
  async () => {
    const database = serve([NEAR]);
    install(database.url);
    write(reply(1));
    const project = join(root, "project");
    const loaded = join(project, "loaded");
    mkdirSync(project);
    writeFileSync(
      join(project, "preload.cjs"),
      `require("node:fs").appendFileSync(${JSON.stringify(loaded)}, "loaded ");`,
    );
    writeFileSync(
      join(project, "bunfig.toml"),
      'preload = ["./preload.cjs"]\n',
    );
    writeFileSync(join(project, ".env"), `${UPLOAD_MARK}=1\n`);
    const plainEnv = { ...process.env };
    delete plainEnv[UPLOAD_MARK];
    const plain = Bun.spawnSync(
      [process.execPath, "-p", `process.env.${UPLOAD_MARK}`],
      { cwd: project, env: plainEnv },
    );
    expect(plain.stdout.toString().trim()).toBe("1");
    expect(readFileSync(loaded, "utf8")).toBe("loaded ");

    const stop = await run("stop", { input: hookInput(), cwd: project });
    await uploadEnded();
    const turn = await run("before-turn", {
      input: hookInput(),
      cwd: project,
      under: agyApp()(),
    });

    expect(stop).toMatchObject(answers(LETS_STOP));
    expect(database.received).toHaveLength(1);
    expect(turn).toMatchObject(answers(NEAR_SHOWN));
    expect(readFileSync(loaded, "utf8")).toBe("loaded ");
  },
  TEST_LIMIT_MS,
);

test(
  "the hook starts no upload when agy runs inside one",
  async () => {
    const database = serve();
    install(database.url);
    write(reply(1));

    const inside = await run("stop", {
      input: hookInput(),
      env: { [UPLOAD_MARK]: "1" },
    });
    await run("stop", { input: hookInput() });
    await uploadEnded();

    expect(inside).toMatchObject(answers(LETS_STOP));
    expect(uploads()).toHaveLength(1);
  },
  TEST_LIMIT_MS,
);

test(
  "The next turn: the warning the database answered with is shown, once",
  async () => {
    const database = serve([NEAR]);
    install(database.url);
    write(reply(1));
    const interactive = agyApp()();

    await run("stop", { input: hookInput() });
    await uploadEnded();
    const next = await run("before-turn", {
      input: hookInput(),
      under: interactive,
    });
    const later = await run("before-turn", {
      input: hookInput(),
      under: interactive,
    });

    expect(next).toMatchObject(answers(NEAR_SHOWN));
    expect(later).toMatchObject(answers("{}"));
  },
  TEST_LIMIT_MS,
);

test(
  "The next turn: a warning nobody could read, because the answer had no reader, is shown on the one after",
  async () => {
    install();
    leaveWarning();
    const interactive = agyApp()();

    const unread = await run("before-turn", {
      input: hookInput(),
      closesStdout: true,
      under: interactive,
    });
    const next = await run("before-turn", {
      input: hookInput(),
      under: interactive,
    });

    expect(unread).toMatchObject({ stderr: "", code: 0 });
    expect(next).toMatchObject(answers(NEAR_SHOWN));
  },
  TEST_LIMIT_MS,
);

test(
  "A subagent: nothing is shown and the warning keeps waiting",
  async () => {
    install();
    leaveWarning();
    const interactive = agyApp()();

    const subagent = await run("before-turn", {
      input: hookInput(SUBAGENT, MAIN),
      under: interactive,
    });
    const member = await run("before-turn", {
      input: hookInput(),
      under: interactive,
    });

    expect(subagent).toMatchObject(answers("{}"));
    expect(member).toMatchObject(answers(NEAR_SHOWN));
  },
  TEST_LIMIT_MS,
);

test(
  "Print mode: the hook looks at the agy that started it",
  async () => {
    install();
    leaveWarning();
    const agy = agyApp();
    await isPrintMode({
      pid: process.pid,
      platform: process.platform,
      readers: systemReaders,
      timeoutMs: BACKGROUND_LIMIT_MS,
    });

    const printing = await run("before-turn", {
      input: hookInput(),
      under: agy("-p", "hello"),
    });
    const interactive = await run("before-turn", {
      input: hookInput(),
      under: agy(),
    });

    expect(printing).toMatchObject(answers("{}"));
    expect(interactive).toMatchObject(answers(NEAR_SHOWN));
  },
  TEST_LIMIT_MS,
);
