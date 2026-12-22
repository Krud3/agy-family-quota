import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import {
  chmod,
  mkdir,
  mkdtemp,
  readFile,
  realpath,
  rm,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { readQuota } from "./quota.ts";

const FAKE = `
const { appendFileSync, readFileSync, writeFileSync } = require("node:fs");
const { join } = require("node:path");
const plan = JSON.parse(readFileSync(join(__dirname, "plan.json"), "utf8"));
const pids = join(__dirname, "pids");
appendFileSync(pids, process.pid + "\\n");
writeFileSync(
  join(__dirname, "call.json"),
  JSON.stringify({ args: process.argv.slice(2), cwd: process.cwd() }),
);
if (plan.leaveChild) {
  const child = Bun.spawn({
    cmd: [process.execPath, "-e", "setTimeout(() => {}, 30000)"],
    stdout: "inherit",
  });
  appendFileSync(pids, child.pid + "\\n");
  child.unref();
}
process.stdout.write(plan.stdout);
if (plan.hang) setTimeout(() => {}, 30000);
else process.exitCode = plan.exitCode;
`;

type Plan = {
  stdout: string;
  exitCode?: number;
  hang?: boolean;
  leaveChild?: boolean;
};

const READ_AT = "2026-12-22T04:19:15.120Z";

let root: string;
let cwd: string;
let fakes: string[];

beforeEach(async () => {
  root = await realpath(await mkdtemp(join(tmpdir(), "quota-")));
  cwd = join(root, "hook folder");
  await mkdir(cwd);
  fakes = [];
});

afterEach(async () => {
  for (const folder of fakes) {
    const pids = await readFile(join(folder, "pids"), "utf8").catch(() => "");
    for (const pid of pids.split("\n").filter(Boolean)) {
      try {
        process.kill(Number(pid), "SIGKILL");
      } catch {}
    }
  }
  await rm(root, {
    recursive: true,
    force: true,
    maxRetries: 10,
    retryDelay: 200,
  });
});

async function fakeAgy(name: string, plan: Plan) {
  const folder = join(root, name);
  await mkdir(folder);
  fakes.push(folder);
  const script = join(folder, "fake.cjs");
  await writeFile(script, FAKE);
  await writeFile(
    join(folder, "plan.json"),
    JSON.stringify({ exitCode: 0, ...plan }),
  );
  if (process.platform === "win32") {
    const path = join(folder, "agy.cmd");
    await writeFile(path, `@"${process.execPath}" "${script}" %*\r\n`);
    return { folder, path };
  }
  const path = join(folder, "agy");
  await writeFile(
    path,
    `#!/bin/sh\nexec '${process.execPath}' '${script}' "$@"\n`,
  );
  await chmod(path, 0o755);
  return { folder, path };
}

function environment(path: string): Record<string, string | undefined> {
  const rest = Object.entries(process.env).filter(
    ([name]) => name.toUpperCase() !== "PATH",
  );
  return { ...Object.fromEntries(rest), PATH: path };
}

function read(
  path: string,
  agyPath?: string,
  timeoutMs = 15_000,
): Promise<unknown> {
  return readQuota({
    env: environment(path),
    platform: process.platform,
    agyPath,
    cwd,
    now: () => new Date(READ_AT),
    timeoutMs,
  });
}

function answer(...buckets: object[]) {
  return JSON.stringify({ command: { data: { groups: [{ buckets }] } } });
}

const WEEKLY = {
  id: "gemini-weekly",
  window: "weekly",
  remaining_fraction: 0.998,
  reset_time: "2026-12-29T04:17:18Z",
};

const WEEKLY_LIMIT = {
  group: "gemini",
  window: "weekly",
  remaining: 0.998,
  resets_at: "2026-12-29T04:17:18Z",
};

describe("A machine with agy", () => {
  test("A machine with agy: each limit's group, window, remaining part and reset time", async () => {
    const agy = await fakeAgy("bin", {
      stdout: JSON.stringify({
        command: {
          data: {
            groups: [
              {
                buckets: [
                  WEEKLY,
                  {
                    id: "gemini-5h",
                    window: "5h",
                    remaining_fraction: 1,
                    reset_time: "2026-12-22T09:17:18Z",
                  },
                ],
              },
              {
                buckets: [
                  {
                    id: "3p-weekly",
                    window: "weekly",
                    remaining_fraction: 0.5,
                    reset_time: "2026-12-28T10:00:00+02:00",
                  },
                  {
                    id: "3p-5h",
                    window: "5h",
                    remaining_fraction: 0,
                    reset_time: "2026-12-22T08:00:00.500Z",
                  },
                  {
                    id: "other-weekly",
                    window: "weekly",
                    remaining_fraction: 0.3,
                  },
                ],
              },
            ],
          },
        },
      }),
    });

    expect(await read(agy.folder)).toEqual({
      read_at: READ_AT,
      limits: [
        WEEKLY_LIMIT,
        {
          group: "gemini",
          window: "5h",
          remaining: 1,
          resets_at: "2026-12-22T09:17:18Z",
        },
        {
          group: "claude_gpt",
          window: "weekly",
          remaining: 0.5,
          resets_at: "2026-12-28T10:00:00+02:00",
        },
        {
          group: "claude_gpt",
          window: "5h",
          remaining: 0,
          resets_at: "2026-12-22T08:00:00.500Z",
        },
      ],
    });
    const call = JSON.parse(
      await readFile(join(agy.folder, "call.json"), "utf8"),
    );
    expect(call).toEqual({ args: ["usage", "--json"], cwd });
  }, 30_000);

  test("A machine with agy: found at the saved path when PATH lacks it", async () => {
    const agy = await fakeAgy("saved (copy) bin", { stdout: answer(WEEKLY) });

    expect(await read(join(root, "empty"), agy.path)).toEqual({
      read_at: READ_AT,
      limits: [WEEKLY_LIMIT],
    });
  }, 30_000);

  test("A machine with agy: the one in PATH goes before the saved one", async () => {
    const inPath = await fakeAgy("bin", { stdout: answer(WEEKLY) });
    const saved = await fakeAgy("saved", {
      stdout: answer({ ...WEEKLY, remaining_fraction: 0.1 }),
    });

    expect(await read(inPath.folder, saved.path)).toEqual({
      read_at: READ_AT,
      limits: [WEEKLY_LIMIT],
    });
  }, 30_000);

  test("A machine with agy: a limit the database would refuse is left out", async () => {
    const agy = await fakeAgy("bin", {
      stdout: answer(
        { ...WEEKLY, id: "gemini-over", remaining_fraction: 1.2 },
        { ...WEEKLY, id: "gemini-under", remaining_fraction: -0.1 },
        { ...WEEKLY, id: "gemini-text", remaining_fraction: "0.5" },
        { ...WEEKLY, id: "gemini-day", window: "daily" },
        { ...WEEKLY, id: "gemini-local", reset_time: "2026-12-29T04:17:18" },
        { ...WEEKLY, id: "gemini-never", reset_time: "2026-13-29T04:17:18Z" },
        WEEKLY,
      ),
    });

    expect(await read(agy.folder)).toEqual({
      read_at: READ_AT,
      limits: [WEEKLY_LIMIT],
    });
  }, 30_000);
});

describe("A machine without agy", () => {
  test("A machine without agy: no quota", async () => {
    expect(await read(join(root, "empty"))).toBeUndefined();
  });

  test("A machine without agy: the saved path no longer exists", async () => {
    expect(
      await read(join(root, "empty"), join(root, "gone", "agy")),
    ).toBeUndefined();
  });
});

describe("agy fails or takes too long", () => {
  test("agy fails or takes too long: it exits with an error", async () => {
    const agy = await fakeAgy("bin", { stdout: answer(WEEKLY), exitCode: 1 });

    expect(await read(agy.folder)).toBeUndefined();
  }, 30_000);

  test.each([
    ["text", "Please sign in"],
    ["nothing", ""],
    ["null", "null"],
    ["another shape", '{"command":{"data":{"groups":{}}}}'],
    ["groups without buckets", '{"command":{"data":{"groups":[null,{}]}}}'],
    ["no limits", '{"command":{"data":{"groups":[{"buckets":[null]}]}}}'],
  ])(
    "agy fails or takes too long: it answers %s",
    async (_, stdout) => {
      const agy = await fakeAgy("bin", { stdout });

      expect(await read(agy.folder)).toBeUndefined();
    },
    30_000,
  );

  test.each([
    ["it hangs", false],
    ["it hangs and a child of it holds its output", true],
  ])(
    "agy fails or takes too long: %s",
    async (_, leaveChild) => {
      const agy = await fakeAgy("bin", {
        stdout: answer(WEEKLY),
        hang: true,
        leaveChild,
      });
      const start = performance.now();

      expect(await read(agy.folder, undefined, 2_000)).toBeUndefined();
      expect(performance.now() - start).toBeLessThan(10_000);
      const pids = await readFile(join(agy.folder, "pids"), "utf8");
      expect(pids.trim().split("\n")).toHaveLength(leaveChild ? 2 : 1);
    },
    30_000,
  );
});

test("A limit nobody has used: it is reported without a reset time", async () => {
  const agy = await fakeAgy("bin", {
    stdout: answer({ id: "3p-5h", window: "5h", remaining_fraction: 1 }),
  });

  expect(await read(agy.folder)).toStrictEqual({
    read_at: READ_AT,
    limits: [{ group: "claude_gpt", window: "5h", remaining: 1 }],
  });
}, 30_000);

test("A limit with nothing left: it is reported as 0 remaining", async () => {
  const agy = await fakeAgy("bin", {
    stdout: answer(
      {
        id: "gemini-weekly",
        window: "weekly",
        reset_time: "2026-12-29T04:17:18Z",
      },
      { id: "gemini-5h", window: "5h" },
      {
        id: "3p-weekly",
        window: "weekly",
        remaining_amount: "12",
        reset_time: "2026-12-29T04:17:18Z",
      },
    ),
  });

  expect(await read(agy.folder)).toEqual({
    read_at: READ_AT,
    limits: [{ ...WEEKLY_LIMIT, remaining: 0 }],
  });
}, 30_000);
