import { existsSync } from "node:fs";

type Limit = {
  group: "gemini" | "claude_gpt";
  window: "weekly" | "5h";
  remaining: number;
  resets_at?: string;
};

export type Quota = { read_at: string; limits: Limit[] };

type Env = Record<string, string | undefined>;

export async function readQuota({
  env,
  platform,
  agyPath,
  cwd,
  now,
  timeoutMs = 20_000,
}: {
  env: Env;
  platform: NodeJS.Platform;
  agyPath: string | undefined;
  cwd: string;
  now: () => Date;
  timeoutMs?: number;
}): Promise<Quota | undefined> {
  const agy = findAgy(env, platform, agyPath, cwd);
  if (!agy) return;
  const output = await run(command(agy, env, platform), env, cwd, timeoutMs);
  if (output === undefined) return;
  const limits = parseLimits(output);
  if (limits.length === 0) return;
  return { read_at: now().toISOString(), limits };
}

function findAgy(
  env: Env,
  platform: NodeJS.Platform,
  saved: string | undefined,
  cwd: string,
) {
  const path =
    platform === "win32"
      ? Object.entries(env).find(([name]) => name.toUpperCase() === "PATH")?.[1]
      : env.PATH;
  const found = path ? Bun.which("agy", { PATH: path, cwd }) : null;
  if (found) return found;
  return saved && existsSync(saved) ? saved : undefined;
}

function command(agy: string, env: Env, platform: NodeJS.Platform) {
  const direct = [agy, "usage", "--json"];
  if (platform !== "win32" || !/\.(cmd|bat)$/i.test(agy)) return direct;
  // `call` keeps cmd.exe from stripping the quotes around a path with spaces.
  return [env.ComSpec ?? "cmd.exe", "/d", "/c", "call", ...direct];
}

async function run(cmd: string[], env: Env, cwd: string, timeoutMs: number) {
  try {
    const child = Bun.spawn({
      cmd,
      cwd,
      env,
      stdin: "ignore",
      stdout: "pipe",
      stderr: "ignore",
      windowsHide: true,
    });
    const reader = child.stdout.getReader();
    let expired = false;
    // A grandchild can hold stdout open after the kill, so the read is cancelled too.
    const timer = setTimeout(() => {
      expired = true;
      child.kill("SIGKILL");
      void reader.cancel();
    }, timeoutMs);
    try {
      const decoder = new TextDecoder();
      let output = "";
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        output += decoder.decode(value, { stream: true });
      }
      const code = await child.exited;
      return !expired && code === 0 ? output + decoder.decode() : undefined;
    } finally {
      clearTimeout(timer);
    }
  } catch {
    return;
  }
}

function parseLimits(output: string) {
  let answer: unknown;
  try {
    answer = JSON.parse(output);
  } catch {
    return [];
  }
  return list(field(field(field(answer, "command"), "data"), "groups"))
    .flatMap((group) => list(field(group, "buckets")))
    .flatMap((bucket) => toLimit(bucket) ?? []);
}

function toLimit(bucket: unknown): Limit | undefined {
  const id = field(bucket, "id");
  const window = field(bucket, "window");
  const resetsAt = field(bucket, "reset_time");
  if (typeof id !== "string") return;
  if (window !== "weekly" && window !== "5h") return;
  if (resetsAt !== undefined && !isTime(resetsAt)) return;

  const group = id.startsWith("gemini-")
    ? "gemini"
    : id.startsWith("3p-")
      ? "claude_gpt"
      : undefined;
  if (!group) return;

  let remaining = field(bucket, "remaining_fraction");
  // agy leaves out empty fields, so a used-up limit may arrive with no amount.
  const hasNoAmount = Object.keys(bucket as object).every(
    (key) => !key.startsWith("remaining"),
  );
  if (hasNoAmount && resetsAt !== undefined) remaining = 0;
  if (typeof remaining !== "number" || remaining < 0 || remaining > 1) return;

  return {
    group,
    window,
    remaining,
    ...(resetsAt !== undefined && { resets_at: resetsAt }),
  };
}

function isTime(value: unknown): value is string {
  return (
    typeof value === "string" &&
    /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2})$/.test(
      value,
    ) &&
    !Number.isNaN(Date.parse(value))
  );
}

function field(value: unknown, name: string): unknown {
  return typeof value === "object" && value !== null
    ? (value as Record<string, unknown>)[name]
    : undefined;
}

function list(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}
