import { readFile } from "node:fs/promises";

export type ProcessReaders = {
  readFile(path: string, signal: AbortSignal): Promise<string>;
  run(command: string[], signal: AbortSignal): Promise<string>;
};

type Ancestor = { ppid: number; isAgy: boolean; args: string[] };

type ReadAncestor = (pid: number) => Promise<Ancestor | undefined>;

const MAX_ANCESTORS = 6;

const PRINT_FLAG = /^--?(p|print|prompt)(=|$)/;

const MAC_AGY = /^(?:[^ ]*\/|\/(?:(?! [-/]).)*?\/)?agy(?= |$)/;

const WINDOWS_ARGUMENT = /(?:\\[\\"]|"(?:\\[\\"]|""|[^"])*(?:"|$)|[^\s"])+/g;

const WINDOWS_QUERY = [
  "powershell.exe",
  "-NoProfile",
  "-NonInteractive",
  "-Command",
  "Get-CimInstance Win32_Process | Select-Object ProcessId,ParentProcessId,Name,CommandLine | ConvertTo-Json -Compress",
];

export const systemReaders: ProcessReaders = {
  readFile: (path, signal) => readFile(path, { encoding: "utf8", signal }),
  async run(command, signal) {
    const child = Bun.spawn(command, {
      stdin: "ignore",
      stdout: "pipe",
      stderr: "ignore",
      windowsHide: true,
      signal,
      killSignal: "SIGKILL",
    });
    const [output, code] = await Promise.all([
      new Response(child.stdout).text(),
      child.exited,
    ]);
    if (code !== 0) throw new Error(`${command[0]} exited with ${code}`);
    return output;
  },
};

function isAgyPath(path: string): boolean {
  return path.split("/").at(-1) === "agy";
}

function linuxAncestors(
  readers: ProcessReaders,
  signal: AbortSignal,
): ReadAncestor {
  return async (pid) => {
    const [cmdline, stat] = await Promise.all([
      readers.readFile(`/proc/${pid}/cmdline`, signal),
      readers.readFile(`/proc/${pid}/stat`, signal),
    ]);
    const [executable = "", ...args] = cmdline.replace(/\0$/, "").split("\0");
    const [, ppid] = stat
      .slice(stat.lastIndexOf(")") + 1)
      .trim()
      .split(" ");
    return { ppid: Number(ppid), isAgy: isAgyPath(executable), args };
  };
}

function macAncestors(
  readers: ProcessReaders,
  signal: AbortSignal,
): ReadAncestor {
  return async (pid) => {
    const output = await readers.run(
      ["ps", "-ww", "-o", "ppid=", "-o", "command=", "-p", String(pid)],
      signal,
    );
    const [, ppid, command = ""] = /^\s*(\d+)\s+(.*)/.exec(output) ?? [];
    const executable = MAC_AGY.exec(command)?.[0];
    return {
      ppid: Number(ppid),
      isAgy: executable !== undefined,
      args: command.slice(executable?.length).trim().split(/\s+/),
    };
  };
}

function windowsAncestor(row: unknown): [number, Ancestor] | undefined {
  if (typeof row !== "object" || row === null) return undefined;
  if (!("ProcessId" in row) || !("ParentProcessId" in row)) return undefined;
  const name = "Name" in row ? String(row.Name) : "";
  const line =
    "CommandLine" in row && typeof row.CommandLine === "string"
      ? row.CommandLine
      : "";
  const [, ...args] = line.match(WINDOWS_ARGUMENT) ?? [];
  return [
    Number(row.ProcessId),
    {
      ppid: Number(row.ParentProcessId),
      isAgy: /^agy(\.exe)?$/i.test(name),
      args: args.map((arg) => arg.replaceAll('"', "")),
    },
  ];
}

function windowsAncestors(
  readers: ProcessReaders,
  signal: AbortSignal,
): ReadAncestor {
  let table: Promise<Map<number, Ancestor>> | undefined;
  const query = async () => {
    const rows = [JSON.parse(await readers.run(WINDOWS_QUERY, signal))].flat();
    return new Map(rows.map(windowsAncestor).filter((entry) => !!entry));
  };
  return async (pid) => {
    table ??= query();
    return (await table).get(pid);
  };
}

async function findPrintFlag(
  pid: number,
  read: ReadAncestor,
): Promise<boolean> {
  let current = pid;
  for (let looked = 0; looked < MAX_ANCESTORS && current > 0; looked++) {
    const ancestor = await read(current);
    if (!ancestor) return false;
    if (ancestor.isAgy) {
      return ancestor.args.some((arg) => PRINT_FLAG.test(arg));
    }
    current = ancestor.ppid;
  }
  return false;
}

export async function isPrintMode({
  pid,
  platform,
  readers,
  timeoutMs,
}: {
  pid: number;
  platform: NodeJS.Platform;
  readers: ProcessReaders;
  timeoutMs: number;
}): Promise<boolean> {
  const limit = new AbortController();
  const expired = new Promise<boolean>((resolve) => {
    limit.signal.addEventListener("abort", () => resolve(false));
  });
  const timer = setTimeout(() => limit.abort(), timeoutMs);
  const ancestors =
    platform === "win32"
      ? windowsAncestors
      : platform === "darwin"
        ? macAncestors
        : linuxAncestors;
  try {
    return await Promise.race([
      expired,
      findPrintFlag(pid, ancestors(readers, limit.signal)),
    ]);
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}
