import { afterEach, beforeEach, expect, test } from "bun:test";
import { spawn } from "node:child_process";
import { once } from "node:events";
import {
  chmodSync,
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { Readable } from "node:stream";
import { text } from "node:stream/consumers";
import { openStore, type Store } from "../runtime/store.ts";
import { main, type System } from "./main.ts";

const IS_WINDOWS = process.platform === "win32";
const TEST_LIMIT_MS = 60_000;
const WAIT_LIMIT_MS = 30_000;
const INSTALLED = new Date("2026-12-01T00:00:00Z");
const LATER = new Date("2026-12-22T04:19:12Z");
const PUBLISHABLE_KEY = "sb_publishable_of_the_test";
const DEVICE_KEY = "afq_of_the_test";
const NEAR = {
  group: "gemini",
  kind: "share_80",
  used: 0.214,
  share: 0.25,
} as const;
const KEY_REFUSED = "The database refused the device key";
const EMPTY = ["", "", ""];
const [ECHO, ICANON, ISIG] =
  process.platform === "darwin" ? [0x8, 0x100, 0x80] : [0x8, 0x2, 0x1];
const TYPING_FLAGS = ECHO | ICANON | ISIG;
const NOTIFY = { Stop: [{ type: "command", command: "notify", timeout: 5 }] };

let root: string;
let home: string;
let folder: string;
let hooksPath: string;
let bin: string;
let cleanups: (() => unknown)[];

beforeEach(() => {
  root = realpathSync.native(mkdtempSync(join(tmpdir(), "agy setup ")));
  home = join(root, "Jo Doe");
  folder = IS_WINDOWS
    ? join(home, "AppData", "Roaming", "agy-family-quota")
    : join(home, ".config", "agy-family-quota");
  hooksPath = join(home, ".gemini", "config", "hooks.json");
  bin = join(root, "bin");
  cleanups = [];
  mkdirSync(home);
  mkdirSync(bin);
});

afterEach(async () => {
  for (const clean of cleanups.toReversed()) await clean();
  rmSync(root, {
    recursive: true,
    force: true,
    maxRetries: 20,
    retryDelay: 200,
  });
}, TEST_LIMIT_MS);

function writeFakeAgy(): string {
  const script = join(bin, "fake.cjs");
  writeFileSync(script, "process.exitCode = 1;\n");
  const path = join(bin, IS_WINDOWS ? "agy.cmd" : "agy");
  writeFileSync(
    path,
    IS_WINDOWS
      ? `@"${process.execPath}" "${script}" %*\r\n`
      : `#!/bin/sh\nexec '${process.execPath}' '${script}' "$@"\n`,
    { mode: 0o755 },
  );
  return path;
}

function serve(warnings: unknown[] = []) {
  const received: { path: string; apikey: string | null; body: unknown }[] = [];
  const server = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    async fetch(request) {
      const body: { device_key?: unknown } = JSON.parse(await request.text());
      const apikey = request.headers.get("apikey");
      received.push({ path: new URL(request.url).pathname, apikey, body });
      if (apikey !== PUBLISHABLE_KEY) {
        return Response.json({ message: "Invalid API key" }, { status: 401 });
      }
      if (body.device_key !== DEVICE_KEY) {
        return Response.json(
          { code: "28000", message: "The device key is not valid" },
          { status: 403 },
        );
      }
      return Response.json({ warnings });
    },
  });
  cleanups.push(() => server.stop(true));
  return { url: `http://127.0.0.1:${server.port}`, received };
}

async function run(
  args: string[],
  {
    answers = [],
    ...system
  }: { answers?: string[] } & Partial<Omit<System, "input">> = {},
) {
  let output = "";
  const print = (printed: string) => {
    output += printed;
  };
  const code = await main(args, {
    platform: process.platform,
    env: { PATH: bin },
    home,
    bunPath: process.execPath,
    now: () => INSTALLED,
    input: Readable.from([answers.map((answer) => `${answer}\n`).join("")]),
    print,
    printError: print,
    ...system,
  });
  for (const answer of answers.slice(1).filter(Boolean)) {
    expect(output).not.toContain(answer);
  }
  expect(output).not.toContain(DEVICE_KEY);
  return { code, output };
}

async function install(url: string, options: Parameters<typeof run>[1] = {}) {
  const result = await run(["install"], {
    answers: [url, PUBLISHABLE_KEY, DEVICE_KEY],
    ...options,
  });
  expect(result.code).toBe(0);
  return result;
}

function childEnv() {
  const own = [
    "PATH",
    "HOME",
    "USERPROFILE",
    "APPDATA",
    "XDG_CONFIG_HOME",
    "MSYSTEM",
  ];
  const inherited = Object.entries(process.env).filter(
    ([name]) => !own.includes(name.toUpperCase()),
  );
  return {
    ...Object.fromEntries(inherited),
    PATH: bin,
    HOME: home,
    USERPROFILE: home,
    BUN_RUNTIME_TRANSPILER_CACHE_PATH: "0",
    ...(IS_WINDOWS && { APPDATA: join(home, "AppData", "Roaming") }),
  };
}

async function runProcess(file: string, args: string[], input: string) {
  const child = spawn(file, args, {
    cwd: root,
    env: childEnv(),
    windowsHide: true,
    windowsVerbatimArguments: true,
  });
  child.stdin.on("error", () => {});
  child.stdin.end(input);
  const [stdout, stderr, [code]] = await Promise.all([
    text(child.stdout),
    text(child.stderr),
    once(child, "exit"),
  ]);
  return { stdout, stderr, code };
}

function withStore<T>(use: (store: Store) => T): T {
  const store = openStore(folder);
  try {
    return use(store);
  } finally {
    store.close();
  }
}

function queue(count: number): void {
  withStore((store) => {
    for (let i = 0; i < count; i++) {
      store.queueReport({ report_id: crypto.randomUUID() });
    }
  });
}

function files(): Record<string, string> {
  return Object.fromEntries(
    readdirSync(root, { recursive: true, encoding: "utf8" })
      .toSorted()
      .map((name) => {
        const path = join(root, name);
        return [
          name,
          statSync(path).isDirectory()
            ? "folder"
            : readFileSync(path).toString("base64"),
        ];
      }),
  );
}

function saveHooks(content: string | object): void {
  mkdirSync(dirname(hooksPath), { recursive: true });
  writeFileSync(
    hooksPath,
    typeof content === "string" ? content : JSON.stringify(content),
  );
}

const hooks = () => JSON.parse(readFileSync(hooksPath, "utf8"));
const config = () =>
  JSON.parse(readFileSync(join(folder, "config.json"), "utf8"));

async function until(done: () => boolean): Promise<void> {
  const limit = performance.now() + WAIT_LIMIT_MS;
  while (!done()) {
    if (performance.now() > limit) throw new Error("It took too long");
    await Bun.sleep(25);
  }
}

async function keepFolderFromBeingDeleted(): Promise<() => Promise<void>> {
  if (!IS_WINDOWS) {
    const parent = dirname(folder);
    chmodSync(parent, 0o500);
    const release = async () => chmodSync(parent, 0o700);
    cleanups.push(release);
    return release;
  }
  const child = spawn(
    process.execPath,
    ["-e", "console.log('ready'); setInterval(() => {}, 1000);"],
    { cwd: folder, windowsHide: true },
  );
  const release = async () => {
    if (child.exitCode !== null || child.signalCode !== null) return;
    child.kill();
    await once(child, "exit");
  };
  cleanups.push(release);
  await once(child.stdout, "data");
  return release;
}

const fakeJwt = (role: string) =>
  [
    { alg: "HS256", typ: "JWT" },
    { iss: "supabase", role },
  ]
    .map((part) => Buffer.from(JSON.stringify(part)).toString("base64url"))
    .concat("c2lnbmF0dXJl")
    .join(".");

test("The first installation: hooks.json has the hook on Stop and PreInvocation", async () => {
  const project = serve();
  const agy = writeFakeAgy();

  const { code, output } = await run(["install"], {
    answers: [
      `  ${project.url}/ `,
      ` ${PUBLISHABLE_KEY}\t`,
      `${DEVICE_KEY}  \r`,
    ],
  });

  expect(code).toBe(0);
  expect(output).toContain("The hook is installed.");
  expect(hooks()).toEqual({
    "agy-family-quota": {
      Stop: [
        {
          type: "command",
          command: expect.stringMatching(/hook\.js['"] stop$/),
          timeout: 10,
        },
      ],
      PreInvocation: [
        {
          type: "command",
          command: expect.stringMatching(/hook\.js['"] before-turn$/),
          timeout: 10,
        },
      ],
    },
  });
  expect(config()).toEqual({
    url: project.url,
    publishable_key: PUBLISHABLE_KEY,
    device_key: DEVICE_KEY,
    agy_path: agy,
  });
  expect(readdirSync(folder).toSorted()).toEqual([
    "bunfig.toml",
    "config.json",
    "hook.js",
    "state.sqlite",
  ]);
  expect(readFileSync(join(folder, "bunfig.toml"), "utf8")).toBe("");
  expect(withStore((store) => store.installedAt())).toEqual(INSTALLED);
  expect(project.received).toEqual([
    {
      path: "/rest/v1/rpc/report_usage",
      apikey: PUBLISHABLE_KEY,
      body: {
        device_key: DEVICE_KEY,
        report: { report_id: expect.stringMatching(/^[0-9a-f-]{36}$/) },
      },
    },
  ]);
});

test("The first installation: without agy it says that the quota won't be read", async () => {
  const { output } = await install(serve().url);

  expect(output).toContain("agy wasn't found");
  expect(config().agy_path).toBeNull();
});

test("The first installation: a warning the check brings is kept for the next turn", async () => {
  await install(serve([NEAR]).url);

  expect(withStore((store) => store.takeWarnings(INSTALLED))).toEqual([NEAR]);
});

test("The first installation: a legacy anon key and http://localhost get as far as the project", async () => {
  const port = new URL(serve().url).port;
  const { code, output } = await run(["install"], {
    answers: [`http://localhost:${port}`, fakeJwt("anon"), DEVICE_KEY],
  });

  expect(code).toBe(1);
  expect(output).toContain("(HTTP 401)");
});

test("The first installation: a missing answer is refused", async () => {
  const project = serve();
  const before = files();

  for (const answers of [
    [],
    ["", PUBLISHABLE_KEY, DEVICE_KEY],
    [project.url, "", DEVICE_KEY],
    [project.url, PUBLISHABLE_KEY, ""],
  ]) {
    const { code, output } = await run(["install"], { answers });
    expect(code).toBe(1);
    expect(output).toContain("Nothing was changed");
  }

  expect(project.received).toEqual([]);
  expect(files()).toEqual(before);
});

type Attempt = { answers: string[]; says: string };

const FAILED_CHECKS: [string, () => Attempt][] = [
  [
    "The device key is wrong",
    () => ({
      answers: [serve().url, PUBLISHABLE_KEY, "afq_another"],
      says: KEY_REFUSED,
    }),
  ],
  [
    "No connection",
    () => ({
      answers: ["http://127.0.0.1:9", PUBLISHABLE_KEY, DEVICE_KEY],
      says: "check the address and the connection",
    }),
  ],
  [
    "No connection: a wrong publishable key is told apart",
    () => ({
      answers: [serve().url, "sb_publishable_another", DEVICE_KEY],
      says: "check the publishable key",
    }),
  ],
];

test.each(FAILED_CHECKS)(
  "%s: the first installation says so and changes nothing",
  async (_, attempt) => {
    const { answers, says } = attempt();
    const before = files();

    const { code, output } = await run(["install"], { answers });

    expect(code).toBe(1);
    expect(output).toContain(says);
    expect(output).toContain("Nothing was changed");
    expect(files()).toEqual(before);
  },
);

test.each(FAILED_CHECKS)(
  "%s: an update says so and changes nothing",
  async (_, attempt) => {
    saveHooks({ notify: NOTIFY });
    await install(serve().url);
    queue(1);
    const { answers, says } = attempt();
    const before = files();

    const { code, output } = await run(["install"], {
      answers,
      now: () => LATER,
    });

    expect(code).toBe(1);
    expect(output).toContain(says);
    expect(files()).toEqual(before);
  },
);

test.each([
  ["http://project.example.com", "https://"],
  ["http://192.168.1.5:54321", "https://"],
  ["http://localhost.example.com", "https://"],
  ["http://127.0.0.1@example.com", "https://"],
  ["ftp://project.example.com", "https://"],
  ["project.example.com", "isn't a valid address"],
  ["https://", "isn't a valid address"],
])("An address without encryption: %s is refused", async (address, says) => {
  const before = files();

  const { code, output } = await run(["install"], {
    answers: [address, PUBLISHABLE_KEY, DEVICE_KEY],
  });

  expect(code).toBe(1);
  expect(output).toContain(says);
  expect(files()).toEqual(before);
});

test.each([
  ["a secret key", "sb_secret_of_the_test"],
  ["a secret key in quotes", '"sb_secret_of_the_test"'],
  ["a service_role key", fakeJwt("service_role")],
])(
  "A secret key by mistake: %s is refused, and isn't sent, saved or shown",
  async (_, key) => {
    const project = serve();
    const before = files();

    const { code, output } = await run(["install"], {
      answers: [project.url, key, DEVICE_KEY],
    });

    expect(code).toBe(1);
    expect(output).toContain("secret key");
    expect(project.received).toEqual([]);
    expect(files()).toEqual(before);
  },
);

test("Updating: with every answer empty the hook is replaced and the saved data stays", async () => {
  const project = serve();
  const agy = writeFakeAgy();
  await install(project.url);
  rmSync(agy);
  queue(2);
  withStore((store) =>
    store.moveCursor("a transcript", { size: 7, last: null }),
  );
  const saved = readFileSync(join(folder, "config.json"), "utf8");
  writeFileSync(join(folder, "hook.js"), "older");
  writeFileSync(join(folder, "bunfig.toml"), "older");

  const { code, output } = await run(["install"], {
    answers: EMPTY,
    now: () => LATER,
  });

  expect(code).toBe(0);
  expect(output).toContain("The hook is updated.");
  expect(readFileSync(join(folder, "config.json"), "utf8")).toBe(saved);
  expect(readFileSync(join(folder, "hook.js"), "utf8")).not.toBe("older");
  expect(readFileSync(join(folder, "bunfig.toml"), "utf8")).toBe("");
  expect(Object.keys(hooks())).toEqual(["agy-family-quota"]);
  expect(
    withStore((store) => [
      store.waitingReports().length,
      store.installedAt(),
      store.cursor("a transcript"),
    ]),
  ).toEqual([2, INSTALLED, { size: 7, last: null }]);
});

test("Updating: only the answer given changes", async () => {
  await install(serve().url);
  const moved = serve();

  await run(["install"], { answers: [moved.url, "", ""] });

  expect(config()).toMatchObject({
    url: moved.url,
    publishable_key: PUBLISHABLE_KEY,
    device_key: DEVICE_KEY,
  });
});

test("Updating: the check isn't shown as a report sent when none was", async () => {
  await install(serve().url);

  await run(["install"], { answers: EMPTY, now: () => LATER });

  const { output } = await run(["status"]);
  expect(output).toContain(
    "No use sent yet, since it was installed on 2026-12-01 00:00 UTC.",
  );
});

test("Updating: the check doesn't replace the time of the last report sent", async () => {
  await install(serve().url);
  withStore((store) => {
    store.queueReport({ report_id: "sent" });
    store.markSent("sent", [], new Date("2026-12-10T08:30:00Z"));
  });

  await run(["install"], { answers: EMPTY, now: () => LATER });

  const { output } = await run(["status"]);
  expect(output).toContain("Last report sent: 2026-12-10 08:30 UTC.");
});

test("Updating: once a refused key is fixed the old error is gone", async () => {
  await install(serve().url);
  queue(1);
  withStore((store) =>
    store.recordError(KEY_REFUSED, new Date("2026-12-10T08:30:00Z")),
  );

  await run(["install"], { answers: EMPTY, now: () => LATER });

  const { output } = await run(["status"]);
  expect(output).toContain("1 report is waiting to be sent.");
  expect(output).not.toContain("Last error");
});

test("Updating: a hook that was turned off stays off, and it says so", async () => {
  saveHooks({ "agy-family-quota": { enabled: false } });

  const { output } = await install(serve().url);

  expect(output).toContain("turned off");
  expect(hooks()["agy-family-quota"].enabled).toBe(false);
});

test("Updating: a damaged database is reported before asking, and nothing changes", async () => {
  await install(serve().url);
  writeFileSync(join(folder, "state.sqlite"), "damaged ".repeat(1_000));
  const before = files();

  const { code, output } = await run(["install"], { answers: EMPTY });

  expect(code).toBe(1);
  expect(output).toContain(join(folder, "state.sqlite"));
  expect(output).not.toContain("address");
  expect(files()).toEqual(before);
});

test("A file that isn't valid: every command says so before asking and changes nothing", async () => {
  saveHooks('{ "notify": {');
  const before = files();

  for (const command of ["install", "status", "remove"]) {
    const { code, output } = await run([command], { answers: EMPTY });
    expect(code).toBe(1);
    expect(output).toContain(`${hooksPath} isn't a valid hooks file`);
    expect(output).not.toContain("address");
  }

  expect(files()).toEqual(before);
});

test("A path with spaces: a Windows path the hook can't run from is refused before asking", async () => {
  const before = files();

  const { code, output } = await run(["install"], {
    platform: "win32",
    env: {},
    bunPath: String.raw`C:\100%\bun.exe`,
    answers: EMPTY,
  });

  expect(code).toBe(1);
  expect(output).toContain("has %");
  expect(output).not.toContain("address");
  expect(files()).toEqual(before);
});

test(
  "The repo is gone: the installed hook still sends what it counts",
  async () => {
    const project = serve();
    const agy = writeFakeAgy();
    const repo = join(root, "repo");
    cpSync(join(import.meta.dir, ".."), join(repo, "hook"), {
      recursive: true,
    });
    const installed = await runProcess(
      process.execPath,
      [join(repo, "hook", "setup", "main.ts"), "install"].map((arg) =>
        IS_WINDOWS ? `"${arg}"` : arg,
      ),
      `${project.url}\n${PUBLISHABLE_KEY}\n${DEVICE_KEY}\n`,
    );
    expect(installed).toMatchObject({ stderr: "", code: 0 });
    expect(installed.stdout).not.toContain(DEVICE_KEY);
    expect(config().agy_path).toBe(agy);
    rmSync(repo, { recursive: true });
    const conversationId = "0b1f8a52-6d1e-4c7a-9a43-2f1f5f0c7d10";
    const transcriptPath = join(
      home,
      ".gemini",
      "antigravity-cli",
      "brain",
      conversationId,
      ".system_generated",
      "logs",
      "transcript_full.jsonl",
    );
    mkdirSync(dirname(transcriptPath), { recursive: true });
    writeFileSync(
      transcriptPath,
      `${JSON.stringify({
        step_index: 1,
        type: "PLANNER_RESPONSE",
        created_at: "2099-01-01T10:00:01Z",
        model: "gemini-4-hydrogen-low",
        input_tokens: 18721,
        cache_read_tokens: 300,
        output_tokens: 210,
      })}\n`,
    );
    const line: string = hooks()["agy-family-quota"].Stop[0].command;

    const stop = await runProcess(
      IS_WINDOWS ? (process.env.ComSpec ?? "cmd.exe") : "/bin/sh",
      IS_WINDOWS ? ["/d", "/s", "/c", `"${line}"`] : ["-c", line],
      JSON.stringify({ conversationId, transcriptPath }),
    );
    await until(
      () =>
        project.received.length === 2 &&
        withStore((store) => store.status().waiting) === 0,
    );

    expect(stop).toEqual({
      stdout: '{"decision":"stop"}',
      stderr: "",
      code: 0,
    });
    expect(project.received[1]?.body).toMatchObject({
      device_key: DEVICE_KEY,
      report: {
        usage: [
          {
            model: "gemini-4-hydrogen-low",
            input_tokens: 18721,
            cached_tokens: 300,
            output_tokens: 210,
          },
        ],
      },
    });
  },
  TEST_LIMIT_MS,
);

async function runInTerminal(steps: [waitFor: string, typed: string][]) {
  let received = "";
  const screen = () => Bun.stripANSI(received);
  const decoder = new TextDecoder();
  const terminal = new Bun.Terminal({
    cols: 200,
    rows: 50,
    data(_, data) {
      received += decoder.decode(data, { stream: true });
    },
  });
  cleanups.push(() => terminal.close());
  const typingFlags = () => terminal.localFlags & TYPING_FLAGS;
  const flags = typingFlags();
  const child = Bun.spawn(
    [process.execPath, join(import.meta.dir, "main.ts"), "install"],
    { cwd: root, env: childEnv(), terminal },
  );
  cleanups.push(() => child.kill());
  for (const [waitFor, typed] of steps) {
    await until(() => screen().includes(waitFor));
    terminal.write(typed);
  }
  const code = await child.exited;
  await Bun.sleep(100);
  return { code, screen: screen(), isRestored: typingFlags() === flags };
}

test(
  "Typing the key: the terminal shows the other answers, and never the device key",
  async () => {
    const { url } = serve();

    const { code, screen, isRestored } = await runInTerminal([
      ["address", `${url}\r`],
      ["publishable", `${PUBLISHABLE_KEY}\r`],
      ["device", `${DEVICE_KEY}x\x7f\r`],
    ]);

    expect(code).toBe(0);
    expect(screen).toContain(PUBLISHABLE_KEY);
    expect(screen).toContain("isn't shown as you type");
    expect(screen).not.toContain(DEVICE_KEY.slice(0, 8));
    expect(isRestored).toBe(true);
    expect(config().device_key).toBe(DEVICE_KEY);
    const status = await run(["status"]);
    expect(status.output).toContain("The hook is installed.");
  },
  TEST_LIMIT_MS,
);

test(
  "Typing the key: the three answers pasted at once don't show it either",
  async () => {
    const { url } = serve();

    const { code, screen } = await runInTerminal([
      ["address", `${url}\r${PUBLISHABLE_KEY}\r${DEVICE_KEY}\r${DEVICE_KEY}\r`],
    ]);

    expect(code).toBe(0);
    expect(screen).not.toContain(DEVICE_KEY.slice(0, 8));
    expect(config().device_key).toBe(DEVICE_KEY);
  },
  TEST_LIMIT_MS,
);

test("Typing the key: input that isn't a terminal gets no promise about what is shown", async () => {
  const { output } = await install(serve().url);

  expect(output).toContain("device key");
  expect(output).not.toContain("isn't shown");
});

test("Typing the key: Git Bash without a real terminal is refused before asking", async () => {
  const before = files();

  const { code, output } = await run(["install"], {
    platform: "win32",
    env: { MSYSTEM: "MINGW64" },
    answers: EMPTY,
  });

  expect(code).toBe(1);
  expect(output).toContain("PowerShell or cmd");
  expect(output).toContain("Nothing was changed");
  expect(output).not.toContain("address");
  expect(files()).toEqual(before);
});

test.each([
  ["Ctrl+C", "\x03"],
  ["Ctrl+D", "\x04"],
])(
  "Typing the key: %s leaves the terminal as it was and changes nothing",
  async (_, key) => {
    const { url, received } = serve();
    const before = files();

    const { code, screen, isRestored } = await runInTerminal([
      ["address", `${url}\r`],
      ["publishable", `${PUBLISHABLE_KEY}\r`],
      ["device", key],
    ]);

    expect(code).toBe(1);
    expect(screen).toContain("Cancelled");
    expect(isRestored).toBe(true);
    expect(received).toEqual([]);
    expect(files()).toEqual(before);
  },
  TEST_LIMIT_MS,
);

test("Everything is fine: the status shows when it last sent a report and that nothing waits", async () => {
  await install(serve().url);
  withStore((store) => {
    store.recordError(KEY_REFUSED, new Date("2026-12-20T00:00:00Z"));
    store.queueReport({ report_id: "sent" });
    store.markSent("sent", [], LATER);
  });

  const { code, output } = await run(["status"]);

  expect(code).toBe(0);
  expect(output).toBe(
    [
      "The hook is installed.",
      "Last report sent: 2026-12-22 04:19 UTC.",
      "No reports are waiting to be sent.",
      "",
    ].join("\n"),
  );
});

test("Everything is fine: before the first use it says that nothing was sent yet", async () => {
  await install(serve().url);

  const { output } = await run(["status"]);

  expect(output).toBe(
    [
      "The hook is installed.",
      "No use sent yet, since it was installed on 2026-12-01 00:00 UTC.",
      "No reports are waiting to be sent.",
      "",
    ].join("\n"),
  );
});

test("Reports are waiting: the status shows two waiting and that the key was refused", async () => {
  await install(serve().url);
  queue(2);
  withStore((store) => store.recordError(KEY_REFUSED, LATER));

  const { output } = await run(["status"]);

  expect(output).toContain("2 reports are waiting to be sent.");
  expect(output).toContain(
    "Last error, 2026-12-22 04:19 UTC: The database refused the device key.",
  );
});

test("Reports are waiting: one refused as invalid is counted apart", async () => {
  await install(serve().url);
  withStore((store) => {
    store.queueReport({ report_id: "refused" });
    store.markRefused("refused", "Refused as invalid", LATER);
  });

  const { output } = await run(["status"]);

  expect(output).toContain("No reports are waiting to be sent.");
  expect(output).toContain("1 report was refused as invalid");
});

test("Not installed: the status says so and creates nothing", async () => {
  const before = files();

  const { code, output } = await run(["status"]);

  expect(code).toBe(0);
  expect(output).toBe("The hook isn't installed on this machine.\n");
  expect(files()).toEqual(before);
});

test("Not installed: the status mentions saved data left without the hook", async () => {
  await install(serve().url);
  saveHooks({});

  const { output } = await run(["status"]);

  expect(output).toContain("The hook isn't installed");
  expect(output).toContain(folder);
});

test("Not installed: the status tells when the hook is turned off", async () => {
  await install(serve().url);
  saveHooks({
    "agy-family-quota": { ...hooks()["agy-family-quota"], enabled: false },
  });

  const { output } = await run(["status"]);

  expect(output).toContain("turned off");
});

test.each([
  ["config.json", "missing", null],
  ["config.json", "damaged", "{}"],
  ["hook.js", "missing", null],
  ["bunfig.toml", "missing", null],
  ["state.sqlite", "missing", null],
  ["state.sqlite", "empty", ""],
  ["state.sqlite", "damaged", "damaged ".repeat(1_000)],
])(
  "Not installed: the status tells that the hook can't work with %s %s",
  async (name, _, content) => {
    await install(serve().url);
    if (content === null) rmSync(join(folder, name));
    else writeFileSync(join(folder, name), content);
    const before = files();

    const { code, output } = await run(["status"]);

    expect(code).toBe(0);
    expect(output).toContain("can't work");
    expect(output).toContain(join(folder, name));
    expect(files()).toEqual(before);
  },
);

test("Not installed: the status tells that the hook can't work without its folder", async () => {
  await install(serve().url);
  rmSync(folder, { recursive: true });

  const { output } = await run(["status"]);

  expect(output).toContain("can't work");
  expect(output).toContain(folder);
  expect(existsSync(folder)).toBe(false);
});

test("Not installed: a damaged database is to be deleted, not only installed again", async () => {
  await install(serve().url);
  writeFileSync(join(folder, "state.sqlite"), "damaged ".repeat(1_000));

  const { output } = await run(["status"]);

  expect(output).toContain("delete it and install again");
  expect(output).not.toContain("Install it again to repair it");
});

test("Not installed: the status tells that the Bun it runs with is gone", async () => {
  const bunPath = join(root, "Cellar", "bun");
  await install(serve().url, { bunPath });

  const { code, output } = await run(["status"]);

  expect(code).toBe(0);
  expect(output).toContain("can't work");
  expect(output).toContain(bunPath);
  expect(output).toContain("Install it again to repair it");
});

test.each([
  ["Stop", (group: object) => ({ ...group, Stop: [] })],
  [
    "PreInvocation",
    (group: object) => ({ ...group, PreInvocation: undefined }),
  ],
  ["Stop", () => ({})],
])(
  "Not installed: the status tells that the command on %s is missing",
  async (event, change) => {
    await install(serve().url);
    saveHooks({ "agy-family-quota": change(hooks()["agy-family-quota"]) });

    const { output } = await run(["status"]);

    expect(output).toContain("can't work");
    expect(output).toContain(`command on ${event} is missing`);
  },
);

test("Not installed: the status tells that a command isn't this hook's", async () => {
  await install(serve().url);
  const { Stop, PreInvocation } = hooks()["agy-family-quota"];
  saveHooks({
    "agy-family-quota": { Stop: PreInvocation, PreInvocation: Stop },
  });

  const { output } = await run(["status"]);

  expect(output).toContain("can't work");
  expect(output).toContain("command on Stop isn't");
  expect(output).toContain("command on PreInvocation isn't");
});

function installElsewhere() {
  const base = join(root, "other settings");
  const env = { PATH: bin, XDG_CONFIG_HOME: base, APPDATA: base };
  return { env, elsewhere: join(base, "agy-family-quota") };
}

test("Not installed: the status names the folder of a hook installed with another config folder", async () => {
  const { env, elsewhere } = installElsewhere();
  await install(serve().url, { env });

  const { output } = await run(["status"]);

  expect(output).toContain("can't work");
  expect(output).toContain(elsewhere);
  expect(output).toContain(folder);
  expect(output).not.toContain("Install it again to repair it");
  expect((await run(["status"], { env })).output).toStartWith(
    "The hook is installed.\n",
  );
});

test("The saved data: a hook installed with another config folder is taken out, and its data is named", async () => {
  const { env, elsewhere } = installElsewhere();
  await install(serve().url, { env });
  const data = readdirSync(elsewhere).toSorted();

  const first = await run(["remove"]);

  expect(first.code).toBe(1);
  expect(first.output).toContain(elsewhere);
  expect(first.output).toContain("device key");
  expect(hooks()).toEqual({});
  expect(readdirSync(elsewhere).toSorted()).toEqual(data);

  const second = await run(["remove"], { env });

  expect(second.code).toBe(0);
  expect(existsSync(elsewhere)).toBe(false);
});

async function installThroughLink() {
  const target = join(root, "dotfiles", "agy");
  mkdirSync(target, { recursive: true });
  mkdirSync(dirname(folder), { recursive: true });
  symlinkSync(target, folder, "junction");
  await install(serve().url);
  writeFileSync(join(target, "state.sqlite-journal"), "");
  return target;
}

test("The saved data: a folder that is a link is deleted with what it points to", async () => {
  const target = await installThroughLink();
  queue(1);

  const { code, output } = await run(["remove"]);

  expect(code).toBe(0);
  expect(output).toContain("1 report was waiting to be sent.");
  expect(readdirSync(dirname(folder))).toEqual([]);
  expect(readdirSync(dirname(target))).toEqual([]);
});

test("The saved data: other files behind a link stay, and it says so", async () => {
  const target = await installThroughLink();
  mkdirSync(join(target, "notes"));
  writeFileSync(join(target, "notes", "mine.txt"), "mine");

  const { code, output } = await run(["remove"]);

  expect(code).toBe(0);
  expect(output).toContain(target);
  expect(readdirSync(dirname(folder))).toEqual([]);
  expect(readdirSync(target)).toEqual(["notes"]);
  expect(readFileSync(join(target, "notes", "mine.txt"), "utf8")).toBe("mine");
});

test("The saved data: a link to a folder that is gone is deleted", async () => {
  const target = await installThroughLink();
  rmSync(target, { recursive: true });

  const { code } = await run(["remove"]);

  expect(code).toBe(0);
  expect(readdirSync(dirname(folder))).toEqual([]);
});

test("The saved data: removing deletes it, and says how many reports were waiting", async () => {
  saveHooks({ notify: NOTIFY });
  await install(serve().url);
  queue(2);
  const neighbour = join(dirname(folder), "another-tool");
  mkdirSync(neighbour);

  const { code, output } = await run(["remove"]);

  expect(code).toBe(0);
  expect(output).toContain("2 reports were waiting to be sent.");
  expect(output).toContain("revoke it in Devices, on the family's page");
  expect(existsSync(folder)).toBe(false);
  expect(existsSync(neighbour)).toBe(true);
  expect(hooks()).toEqual({ notify: NOTIFY });
});

test("The saved data: a damaged database doesn't stop its removal", async () => {
  await install(serve().url);
  writeFileSync(join(folder, "state.sqlite"), "damaged ".repeat(1_000));

  const { code, output } = await run(["remove"]);

  expect(code).toBe(0);
  expect(output).toContain("isn't known");
  expect(existsSync(folder)).toBe(false);
});

test("The saved data: a folder left without the hook is deleted", async () => {
  await install(serve().url);
  queue(1);
  rmSync(hooksPath);

  const { code, output } = await run(["remove"]);

  expect(code).toBe(0);
  expect(output).toContain("1 report was waiting to be sent.");
  expect(existsSync(folder)).toBe(false);
  expect(existsSync(hooksPath)).toBe(false);
});

test("The saved data: a hook left without its folder is taken out", async () => {
  await install(serve().url);
  rmSync(folder, { recursive: true });

  const { code, output } = await run(["remove"]);

  expect(code).toBe(0);
  expect(output).toContain(`There was no saved data in ${folder}.`);
  expect(output).toContain("The hook is removed.");
  expect(hooks()).toEqual({});
});

test(
  "The saved data: a folder still in use is deleted when it's free",
  async () => {
    await install(serve().url);
    const release = await keepFolderFromBeingDeleted();
    let output = "";

    const removing = run(["remove"], {
      print: (printed) => {
        output += printed;
      },
    });
    await until(() => output.includes("can't be deleted yet"));
    await release();

    expect((await removing).code).toBe(0);
    expect(output).toContain(`${folder} can't be deleted yet (`);
    expect(output).toContain("Trying again");
    expect(existsSync(folder)).toBe(false);
  },
  TEST_LIMIT_MS,
);

test(
  "The saved data: a folder that can't be deleted is named, and removing again finishes",
  async () => {
    await install(serve().url);
    const release = await keepFolderFromBeingDeleted();

    const first = await run(["remove"], { deleteLimitMs: 300 });
    expect(first.code).toBe(1);
    expect(first.output).toContain(folder);
    expect(existsSync(folder)).toBe(true);
    expect(hooks()).toEqual({});
    await release();
    const second = await run(["remove"]);

    expect(second.code).toBe(0);
    expect(existsSync(folder)).toBe(false);
  },
  TEST_LIMIT_MS,
);

test("It wasn't installed: removing changes nothing and says so", async () => {
  saveHooks({ notify: NOTIFY });
  const before = files();

  const { code, output } = await run(["remove"]);

  expect(code).toBe(0);
  expect(output).toBe("The hook isn't installed on this machine.\n");
  expect(files()).toEqual(before);
});

test.each([[[]], [["uninstall"]], [["status", "extra"]]])(
  "the usage is shown for %j",
  async (args) => {
    const before = files();

    const { code, output } = await run(args);

    expect(code).toBe(2);
    expect(output).toContain("install | status | remove");
    expect(files()).toEqual(before);
  },
);
