import { afterEach, beforeEach, expect, test } from "bun:test";
import {
  chmod,
  lstat,
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  realpath,
  rm,
  stat,
  symlink,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  InvalidHooksFile,
  readHookGroup,
  removeHookGroup,
  writeHookGroup,
} from "./hooks-file.ts";

const COMMANDS = { stop: "run stop", beforeTurn: "run before-turn" };

const OURS = {
  Stop: [{ type: "command", command: "run stop", timeout: 10 }],
  PreInvocation: [{ type: "command", command: "run before-turn", timeout: 10 }],
};

const LINTER = {
  enabled: false,
  PostToolUse: [
    { matcher: "*", hooks: [{ type: "command", command: "lint" }] },
  ],
};

const NOTIFY = { Stop: [{ type: "command", command: "notify", timeout: 5 }] };

const BACKUP = "hooks.json.agy-family-quota-backup";

let root: string;
let folder: string;
let path: string;

beforeEach(async () => {
  root = await realpath(await mkdtemp(join(tmpdir(), "hooks-file-")));
  folder = join(root, ".gemini", "config");
  path = join(folder, "hooks.json");
});

afterEach(async () => {
  await rm(root, { recursive: true, force: true });
});

async function save(content: unknown) {
  await mkdir(folder, { recursive: true });
  const bytes = Buffer.isBuffer(content)
    ? Buffer.from(content)
    : Buffer.from(
        typeof content === "string"
          ? content
          : JSON.stringify(content, null, 4),
      );
  await writeFile(path, bytes);
  return bytes;
}

async function saved() {
  return JSON.parse(await readFile(path, "utf8"));
}

test("A file with other hooks: their groups are the same after installing, in their order", async () => {
  await save({ linter: LINTER, notify: NOTIFY });

  await writeHookGroup(path, COMMANDS);

  const hooks = await saved();
  expect(Object.keys(hooks)).toEqual(["linter", "notify", "agy-family-quota"]);
  expect(hooks).toStrictEqual({
    linter: LINTER,
    notify: NOTIFY,
    "agy-family-quota": OURS,
  });
});

test("A file with other hooks: updating our group leaves it between them", async () => {
  await save({ linter: LINTER, "agy-family-quota": {}, notify: NOTIFY });

  await writeHookGroup(path, COMMANDS);

  expect(Object.keys(await saved())).toEqual([
    "linter",
    "agy-family-quota",
    "notify",
  ]);
});

test("A file with other hooks: what changed after it was read isn't lost", async () => {
  await save({ linter: LINTER });
  await readHookGroup(path);
  await save({ linter: LINTER, notify: NOTIFY });

  await writeHookGroup(path, COMMANDS);

  expect(await saved()).toStrictEqual({
    linter: LINTER,
    notify: NOTIFY,
    "agy-family-quota": OURS,
  });
});

test("A file with other hooks: it is written with 2 spaces, and no temporary file stays", async () => {
  await save({ notify: NOTIFY });

  await writeHookGroup(path, COMMANDS);

  expect(await readFile(path, "utf8")).toStartWith('{\n  "notify": {\n    ');
  expect((await readdir(folder)).sort()).toEqual(["hooks.json", BACKUP]);
});

test("A file with other hooks: a linked file stays linked and keeps its permissions", async () => {
  const real = join(root, "dotfiles", "antigravity.json");
  await mkdir(join(root, "dotfiles"));
  await writeFile(real, JSON.stringify({ notify: NOTIFY }));
  await chmod(real, 0o640);
  await mkdir(folder, { recursive: true });
  await symlink(real, path);

  await writeHookGroup(path, COMMANDS);

  expect((await lstat(path)).isSymbolicLink()).toBe(true);
  expect(JSON.parse(await readFile(real, "utf8"))).toStrictEqual({
    notify: NOTIFY,
    "agy-family-quota": OURS,
  });
  if (process.platform !== "win32") {
    expect((await stat(real)).mode & 0o777).toBe(0o640);
  }
});

test("There is no file: it is created with only this hook", async () => {
  expect(await readHookGroup(path)).toBeUndefined();

  await writeHookGroup(path, COMMANDS);

  expect(await saved()).toStrictEqual({ "agy-family-quota": OURS });
  expect(await readdir(folder)).toEqual(["hooks.json"]);
  expect(await readHookGroup(path)).toEqual({
    enabled: true,
    commands: COMMANDS,
  });
});

test("There is no file: a link to one not created yet stays a link", async () => {
  const real = join(root, "dotfiles", "antigravity.json");
  await mkdir(folder, { recursive: true });
  await symlink(real, path);

  await writeHookGroup(path, COMMANDS);

  expect((await lstat(path)).isSymbolicLink()).toBe(true);
  expect(JSON.parse(await readFile(real, "utf8"))).toStrictEqual({
    "agy-family-quota": OURS,
  });
});

test.each([
  ["cut short", '{ "notify": {'],
  ["empty", ""],
  ["a list", "[]"],
  ["null", "null"],
  ["a text", '"notify"'],
  ["our group as a list", '{ "agy-family-quota": [] }'],
  ["our group as null", '{ "agy-family-quota": null }'],
  ["our group as a text", '{ "agy-family-quota": "off" }'],
  ["behind a byte order mark", "\uFEFF{}"],
  [
    "saved as Windows-1252",
    Buffer.from(
      '{ "notify": { "command": "C:\\\\Users\\\\Jos\u00e9\\\\n.exe" } }',
      "latin1",
    ),
  ],
])(
  "A file that isn't valid: %s is refused and left as it was",
  async (_, content) => {
    const original = await save(content);

    await expect(readHookGroup(path)).rejects.toBeInstanceOf(InvalidHooksFile);
    await expect(writeHookGroup(path, COMMANDS)).rejects.toBeInstanceOf(
      InvalidHooksFile,
    );
    await expect(removeHookGroup(path)).rejects.toBeInstanceOf(
      InvalidHooksFile,
    );

    expect(await readFile(path)).toEqual(original);
    expect(await readdir(folder)).toEqual(["hooks.json"]);
  },
);

test("The copy: the original content is next to the file, byte for byte", async () => {
  const original = await save(
    '{\r\n\t"notify": { "command": "C:\\\\Users\\\\José\\\\n.exe" }\r\n}',
  );

  await writeHookGroup(path, COMMANDS);

  expect(await readFile(join(folder, BACKUP))).toEqual(original);
});

test("The copy: later changes don't overwrite it", async () => {
  const original = await save({ notify: NOTIFY });
  await writeHookGroup(path, COMMANDS);

  await writeHookGroup(path, COMMANDS);
  await removeHookGroup(path);
  await save({ linter: LINTER });
  await writeHookGroup(path, COMMANDS);

  expect(await readFile(join(folder, BACKUP))).toEqual(original);
});

test.each([
  ["installing", () => writeHookGroup(path, COMMANDS)],
  ["removing", () => removeHookGroup(path)],
])(
  "The copy: a synced file that already has this hook is copied before %s",
  async (_, change) => {
    const original = await save({ "agy-family-quota": {}, notify: NOTIFY });

    await change();

    expect(await readFile(join(folder, BACKUP))).toEqual(original);
  },
);

test("The copy: a file this hook created is copied before its next change", async () => {
  await writeHookGroup(path, COMMANDS);
  const original = await save({ ...(await saved()), notify: NOTIFY });

  await writeHookGroup(path, COMMANDS);

  expect(await readFile(join(folder, BACKUP))).toEqual(original);
});

test("Installing twice: the file has the hook once, with the latest commands", async () => {
  await writeHookGroup(path, { stop: "old stop", beforeTurn: "old turn" });

  await writeHookGroup(path, COMMANDS);
  const first = await readFile(path, "utf8");
  await writeHookGroup(path, COMMANDS);

  expect(await readFile(path, "utf8")).toBe(first);
  expect(first.split('"agy-family-quota"')).toHaveLength(2);
  expect(await saved()).toStrictEqual({ "agy-family-quota": OURS });
});

test("The member had turned it off: it stays off", async () => {
  await save({ "agy-family-quota": { enabled: false } });
  expect(await readHookGroup(path)).toEqual({ enabled: false, commands: {} });

  await writeHookGroup(path, COMMANDS);

  expect(await saved()).toStrictEqual({
    "agy-family-quota": { enabled: false, ...OURS },
  });
  expect(await readHookGroup(path)).toEqual({
    enabled: false,
    commands: COMMANDS,
  });
});

test("Removing next to other hooks: only this hook's group is gone", async () => {
  await save({ linter: LINTER, "agy-family-quota": OURS, notify: NOTIFY });

  expect(await removeHookGroup(path)).toBe(true);

  const hooks = await saved();
  expect(Object.keys(hooks)).toEqual(["linter", "notify"]);
  expect(hooks).toStrictEqual({ linter: LINTER, notify: NOTIFY });
  expect(await readHookGroup(path)).toBeUndefined();
});

test("Removing next to other hooks: a file with only this hook stays empty", async () => {
  await writeHookGroup(path, COMMANDS);

  expect(await removeHookGroup(path)).toBe(true);

  expect(await saved()).toStrictEqual({});
});

test("Removing next to other hooks: without this hook nothing changes", async () => {
  const original = await save({ notify: NOTIFY });

  expect(await removeHookGroup(path)).toBe(false);

  expect(await readFile(path)).toEqual(original);
  expect(await readdir(folder)).toEqual(["hooks.json"]);
});

test("Removing next to other hooks: without a file none is created", async () => {
  expect(await removeHookGroup(path)).toBe(false);

  expect(await readdir(root)).toEqual([]);
});

test.each([
  ["no handlers", { Stop: [], PreInvocation: [] }],
  ["handlers that aren't a list", { Stop: "run stop", PreInvocation: null }],
  [
    "handlers without a command",
    { Stop: [null, 1], PreInvocation: [{ type: "command", command: 7 }] },
  ],
  ["a handler of another type", { Stop: [{ type: "url", command: "x" }] }],
])("a group with %s has no commands", async (_, group) => {
  await save({ "agy-family-quota": group });

  expect(await readHookGroup(path)).toEqual({ enabled: true, commands: {} });
});
