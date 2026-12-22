import {
  chmod,
  mkdir,
  readFile,
  readlink,
  realpath,
  rename,
  rm,
  stat,
  writeFile,
} from "node:fs/promises";
import { dirname, resolve } from "node:path";

const NAME = "agy-family-quota";

const TIMEOUT_SECONDS = 10;

type JsonObject = Record<string, unknown>;

export class InvalidHooksFile extends Error {
  constructor(path: string) {
    super(`${path} isn't a valid hooks file`);
    this.name = "InvalidHooksFile";
  }
}

export async function readHookGroup(
  path: string,
): Promise<{ enabled: boolean } | undefined> {
  const { group } = await load(path);
  return group && { enabled: group.enabled !== false };
}

export async function writeHookGroup(
  path: string,
  commands: { stop: string; beforeTurn: string },
): Promise<void> {
  const file = await load(path);
  const handlers = (command: string) => [
    { type: "command", command, timeout: TIMEOUT_SECONDS },
  ];
  file.hooks[NAME] = {
    ...(file.group &&
      "enabled" in file.group && { enabled: file.group.enabled }),
    Stop: handlers(commands.stop),
    PreInvocation: handlers(commands.beforeTurn),
  };
  await save(path, file);
}

export async function removeHookGroup(path: string): Promise<boolean> {
  const file = await load(path);
  if (!file.group) return false;
  delete file.hooks[NAME];
  await save(path, file);
  return true;
}

async function load(path: string) {
  const text = await readFile(path, "utf8").catch(ignore("ENOENT"));
  if (text === undefined) return { text, hooks: {} as JsonObject };
  let hooks: unknown;
  try {
    hooks = JSON.parse(text);
  } catch {
    throw new InvalidHooksFile(path);
  }
  if (!isObject(hooks)) throw new InvalidHooksFile(path);
  const group = hooks[NAME];
  if (group !== undefined && !isObject(group)) throw new InvalidHooksFile(path);
  return { text, hooks, group };
}

async function save(
  path: string,
  { text, hooks, group }: Awaited<ReturnType<typeof load>>,
) {
  const target = await followLinks(path);
  const mode = (await stat(target).catch(ignore("ENOENT")))?.mode;
  await mkdir(dirname(target), { recursive: true });
  if (text !== undefined && !group) {
    await writeFile(`${path}.${NAME}-backup`, text, { flag: "wx", mode }).catch(
      ignore("EEXIST"),
    );
  }
  const temporary = `${target}.${crypto.randomUUID()}.tmp`;
  try {
    await writeFile(temporary, `${JSON.stringify(hooks, null, 2)}\n`, { mode });
    // The umask may have narrowed the mode given to writeFile.
    if (mode !== undefined) await chmod(temporary, mode);
    await rename(temporary, target);
  } finally {
    await rm(temporary, { force: true });
  }
}

async function followLinks(path: string): Promise<string> {
  const real = await realpath(path).catch(ignore("ENOENT"));
  if (real !== undefined) return real;
  const link = await readlink(path).catch(ignore("ENOENT"));
  if (link === undefined) return path;
  return followLinks(resolve(await realpath(dirname(path)), link));
}

function ignore(code: string) {
  return (error: unknown): undefined => {
    if ((error as NodeJS.ErrnoException).code !== code) throw error;
  };
}

function isObject(value: unknown): value is JsonObject {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
