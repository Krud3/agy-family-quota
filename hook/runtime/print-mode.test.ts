import { describe, expect, test } from "bun:test";
import { isPrintMode, type ProcessReaders, systemReaders } from "./print-mode";

type Platform = "linux" | "darwin" | "win32";

type FakeProcess = {
  pid: number;
  ppid: number;
  argv: string[];
  comm?: string;
  name?: string;
  commandLine?: string | null;
};

const platforms: Platform[] = ["linux", "darwin", "win32"];

function baseName(path: string): string {
  return path.split(/[\\/]/).at(-1) ?? path;
}

function fakeReaders(
  platform: Platform,
  table: FakeProcess[],
): ProcessReaders & { calls: string[] } {
  const calls: string[] = [];
  const find = (pid: number) => {
    const found = table.find((entry) => entry.pid === pid);
    if (!found) throw new Error(`no process ${pid}`);
    return found;
  };
  return {
    calls,
    async readFile(path) {
      calls.push(path);
      const match = /^\/proc\/(\d+)\/(cmdline|stat)$/.exec(path);
      if (platform !== "linux" || !match) throw new Error(`no file ${path}`);
      const entry = find(Number(match[1]));
      if (match[2] === "cmdline") return `${entry.argv.join("\0")}\0`;
      const comm = entry.comm ?? baseName(entry.argv[0] ?? "").slice(0, 15);
      return `${entry.pid} (${comm}) S ${entry.ppid} ${entry.pid} ${entry.pid} 0 -1 4194304 1 0 0 0\n`;
    },
    async run(command) {
      calls.push(command.join(" "));
      if (platform === "darwin" && command[0] === "ps") {
        return macPs(command, find(Number(command.at(-1))));
      }
      if (platform === "win32" && command.join(" ").includes("Win32_Process")) {
        return `${JSON.stringify(
          table.map((entry) => ({
            ProcessId: entry.pid,
            ParentProcessId: entry.ppid,
            Name: entry.name ?? baseName(entry.argv[0] ?? ""),
            CommandLine:
              entry.commandLine === undefined
                ? entry.argv.join(" ")
                : entry.commandLine,
          })),
        )}\r\n`;
      }
      throw new Error(`unexpected command ${command.join(" ")}`);
    },
  };
}

// On macOS a header takes the rest of its argument, commas included, so `ppid=,command=` is one column.
function macPs(command: string[], { ppid, argv }: FakeProcess): string {
  const columns = command
    .filter((_, index) => command[index - 1] === "-o")
    .flatMap((list) => list.replace(/=.*/, "").split(","));
  const values: Record<string, string> = {
    ppid: String(ppid).padStart(5),
    command: argv.join(" "),
  };
  return `${columns.map((column) => values[column]).join(" ")}\n`;
}

function underShell(agy: string[], extra: Partial<FakeProcess> = {}) {
  return [
    { pid: 300, ppid: 200, argv: ["sh", "-c", "bun hook.js before-turn"] },
    { pid: 200, ppid: 100, argv: agy, ...extra },
    { pid: 100, ppid: 1, argv: ["bash"] },
  ];
}

function ask(
  platform: Platform,
  table: FakeProcess[],
  readers: ProcessReaders = fakeReaders(platform, table),
) {
  return isPrintMode({
    pid: table[0]?.pid ?? 300,
    platform,
    readers,
    timeoutMs: 1000,
  });
}

function chain(length: number): FakeProcess[] {
  return Array.from({ length }, (_, index) => ({
    pid: 1000 - index,
    ppid: index === length - 1 ? 1 : 999 - index,
    argv: index === length - 1 ? ["agy", "-p", "hi"] : ["sh"],
  }));
}

describe.each(platforms)("Print mode on %s", (platform) => {
  test.each(["-p", "--p", "-print", "--print", "-prompt", "--prompt"])(
    "Print mode: %s alone",
    async (flag) => {
      expect(await ask(platform, underShell(["agy", flag, "hi"]))).toBe(true);
    },
  );

  test.each(["-p", "--p", "-print", "--print", "-prompt", "--prompt"])(
    "Print mode: %s followed by =",
    async (flag) => {
      expect(await ask(platform, underShell(["agy", `${flag}=hi`]))).toBe(true);
    },
  );

  test("Print mode: the flag after other options", async () => {
    const table = underShell(["agy", "--model", "pro", "-p", "hi"]);
    expect(await ask(platform, table)).toBe(true);
  });

  test("an interactive agy is not print mode", async () => {
    const table = underShell(["agy", "--model", "pro", "--profile", "-pp"]);
    expect(await ask(platform, table)).toBe(false);
  });

  test("Print mode: the sixth process from the parent still decides", async () => {
    expect(await ask(platform, chain(6))).toBe(true);
  });

  test("an agy beyond six processes is not looked at", async () => {
    expect(await ask(platform, chain(7))).toBe(false);
  });

  test("only the first agy ancestor decides", async () => {
    const table = [
      { pid: 300, ppid: 200, argv: ["agy"] },
      { pid: 200, ppid: 1, argv: ["agy", "-p", "hi"] },
    ];
    expect(await ask(platform, table)).toBe(false);
  });

  test("another program's -p does not count", async () => {
    const table = [
      { pid: 300, ppid: 200, argv: ["mkdir", "-p", "x"] },
      { pid: 200, ppid: 1, argv: ["agy-helper", "-p"] },
    ];
    expect(await ask(platform, table)).toBe(false);
  });

  test("The mode can't be told: no agy among the ancestors", async () => {
    const table = [
      { pid: 300, ppid: 200, argv: ["sh"] },
      { pid: 200, ppid: 1, argv: ["bash"] },
    ];
    expect(await ask(platform, table)).toBe(false);
  });

  test("The mode can't be told: the processes can't be read", async () => {
    const failing: ProcessReaders = {
      readFile: () => Promise.reject(new Error("denied")),
      run: () => Promise.reject(new Error("denied")),
    };
    expect(await ask(platform, underShell(["agy", "-p"]), failing)).toBe(false);
  });

  test("The mode can't be told: the time limit passes", async () => {
    let aborted = false;
    const never = (signal: AbortSignal) =>
      new Promise<string>(() => {
        signal.addEventListener("abort", () => {
          aborted = true;
        });
      });
    const answer = await isPrintMode({
      pid: 300,
      platform,
      readers: {
        readFile: (_, signal) => never(signal),
        run: (_, signal) => never(signal),
      },
      timeoutMs: 20,
    });
    expect(answer).toBe(false);
    expect(aborted).toBe(true);
  });
});

test.each<[Platform, string]>([
  ["linux", "/home/a b/.local/bin/agy"],
  ["darwin", "/Users/a/My Tools/bin/agy"],
  ["darwin", "./bin/agy"],
])("Print mode: agy by its path on %s, %s", async (platform, path) => {
  expect(await ask(platform, underShell([path, "-p", "hi"]))).toBe(true);
});

test.each([
  '"C:\\Program Files\\Antigravity\\agy.exe" -p "say hi"',
  '"C:\\Program Files\\Antigravity\\AGY.EXE" "--print" hi',
  "agy -p hi",
  'agy.exe --dir "C:\\x\\\\" --prompt=hi',
])("Print mode: the Windows command line %s", async (commandLine) => {
  const table = underShell(["agy"], { name: "agy.exe", commandLine });
  expect(await ask("win32", table)).toBe(true);
});

test.each([
  '"C:\\My -p Tools\\agy.exe"',
  'agy.exe -i "explain the -p flag"',
  'agy.exe -i "say \\"hi\\" -p now"',
  null,
])("no flag in the Windows command line %s", async (commandLine) => {
  const table = underShell(["agy"], { name: "agy.exe", commandLine });
  expect(await ask("win32", table)).toBe(false);
});

test("a flag inside a longer argument is not the flag on linux", async () => {
  const table = underShell(["agy", "-i", "explain the -p flag"]);
  expect(await ask("linux", table)).toBe(false);
});

test("a flag word inside a prompt counts on darwin, which has no quoting", async () => {
  const table = underShell(["agy", "-i", "explain the -p flag"]);
  expect(await ask("darwin", table)).toBe(true);
});

test.each<{ argv: string[] }>([
  { argv: ["/bin/zsh", "-c", "/usr/local/bin/agy", "-p"] },
  { argv: ["/usr/bin/node", "/opt/tools/agy", "-p"] },
])(
  "a command that only mentions agy is not agy on darwin: $argv",
  async ({ argv }) => {
    expect(await ask("darwin", underShell(argv))).toBe(false);
  },
);

test("a process name with spaces and parentheses doesn't hide the parent", async () => {
  const table = [
    { pid: 300, ppid: 200, argv: ["sh"], comm: "a) S 7 (b" },
    { pid: 200, ppid: 1, argv: ["agy", "-p"] },
  ];
  expect(await ask("linux", table)).toBe(true);
});

test("Windows asks for the process table once", async () => {
  const table = chain(6);
  const readers = fakeReaders("win32", table);
  await ask("win32", table, readers);
  expect(readers.calls).toHaveLength(1);
});

test("The mode can't be told: the real reader finds no agy -p above a child process", async () => {
  const marker = "print-mode-marker";
  const child = Bun.spawn(
    [process.execPath, "-e", "setTimeout(() => {}, 60000)", marker],
    { stdin: "ignore", stdout: "ignore", stderr: "ignore" },
  );
  const read: string[] = [];
  const record = async (text: Promise<string>) => {
    read.push(await text);
    return text;
  };
  try {
    const answer = await isPrintMode({
      pid: child.pid,
      platform: process.platform,
      readers: {
        readFile: (path, signal) =>
          record(systemReaders.readFile(path, signal)),
        run: (command, signal) => record(systemReaders.run(command, signal)),
      },
      timeoutMs: 30000,
    });
    expect(answer).toBe(false);
    expect(read.join("\n")).toContain(marker);
  } finally {
    child.kill();
    await child.exited;
  }
}, 60000);
