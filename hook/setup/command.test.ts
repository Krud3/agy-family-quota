import { afterEach, beforeEach, expect, test } from "bun:test";
import { spawnSync } from "node:child_process";
import {
  copyFile,
  mkdir,
  mkdtemp,
  realpath,
  rm,
  symlink,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { hookCommand, readHookCommand } from "./command.ts";

let root: string;

beforeEach(async () => {
  root = await realpath(await mkdtemp(join(tmpdir(), "command-")));
});

afterEach(async () => {
  await rm(root, {
    recursive: true,
    force: true,
    maxRetries: 10,
    retryDelay: 200,
  });
});

async function memberHome(name: string) {
  const home = join(root, name);
  const bin = join(home, "bin");
  const folder = join(home, "agy-family-quota");
  await mkdir(bin, { recursive: true });
  await mkdir(folder);
  const bunPath = join(bin, process.platform === "win32" ? "bun.exe" : "bun");
  if (process.platform === "win32") await copyFile(process.execPath, bunPath);
  else await symlink(process.execPath, bunPath);
  await writeFile(join(folder, "bunfig.toml"), "");
  await writeFile(
    join(folder, "hook.js"),
    "console.log(JSON.stringify(process.argv.slice(2)));\n",
  );
  return { bunPath, folder };
}

function shells(line: string): [string, string[]][] {
  if (process.platform !== "win32") return [["/bin/sh", ["-c", line]]];
  const cmd = process.env.ComSpec ?? "cmd.exe";
  return [
    [cmd, ["/d", "/s", "/c", `"${line}"`]],
    [cmd, ["/d", "/c", line]],
  ];
}

test.each([
  ["a space", "Jo Doe", "stop"],
  ["a quote", "O'Brien Jr", "before-turn"],
] as const)(
  "A path with spaces: the command runs through the system's shell from a folder with %s in its name",
  async (_, name, subcommand) => {
    const { bunPath, folder } = await memberHome(name);
    const line = hookCommand({
      platform: process.platform,
      bunPath,
      folder,
      subcommand,
    });

    for (const [shell, args] of shells(line)) {
      const result = spawnSync(shell, args, {
        cwd: root,
        encoding: "utf8",
        windowsVerbatimArguments: true,
      });
      expect(result.stderr).toBe("");
      expect(result.status).toBe(0);
      expect(JSON.parse(result.stdout)).toEqual([subcommand]);
    }
  },
  60_000,
);

test("A path with spaces: the command on Linux", () => {
  expect(
    hookCommand({
      platform: "linux",
      bunPath: "/home/Jo Doe/.bun/bin/bun",
      folder: "/home/Jo Doe/.config/agy-family-quota",
      subcommand: "stop",
    }),
  ).toBe(
    "'/home/Jo Doe/.bun/bin/bun' --config='/home/Jo Doe/.config/agy-family-quota/bunfig.toml' --no-env-file '/home/Jo Doe/.config/agy-family-quota/hook.js' stop",
  );
});

test("A path with spaces: the command on macOS, with a quote in the path", () => {
  expect(
    hookCommand({
      platform: "darwin",
      bunPath: "/Users/O'Brien/.bun/bin/bun",
      folder: "/Users/O'Brien/.config/agy-family-quota",
      subcommand: "before-turn",
    }),
  ).toBe(
    String.raw`'/Users/O'\''Brien/.bun/bin/bun' --config='/Users/O'\''Brien/.config/agy-family-quota/bunfig.toml' --no-env-file '/Users/O'\''Brien/.config/agy-family-quota/hook.js' before-turn`,
  );
});

test("A path with spaces: the command on Windows", () => {
  expect(
    hookCommand({
      platform: "win32",
      bunPath: String.raw`C:\Users\Jo Doe\.bun\bin\bun.exe`,
      folder: String.raw`C:\Users\Jo Doe\AppData\Roaming\agy-family-quota`,
      subcommand: "stop",
    }),
  ).toBe(
    String.raw`call "C:\Users\Jo Doe\.bun\bin\bun.exe" --config="C:\Users\Jo Doe\AppData\Roaming\agy-family-quota\bunfig.toml" --no-env-file "C:\Users\Jo Doe\AppData\Roaming\agy-family-quota\hook.js" stop`,
  );
});

test.each([
  ["%", String.raw`C:\Users\100%\bun.exe`, String.raw`C:\Users\Jo\agy`],
  ["^", String.raw`C:\Users\Jo\bun.exe`, String.raw`C:\Users\J^o\agy`],
])(
  "A path with spaces: a Windows path with %s is refused",
  (character, bunPath, folder) => {
    const build = (platform: NodeJS.Platform) =>
      hookCommand({ platform, bunPath, folder, subcommand: "stop" });

    expect(() => build("win32")).toThrow(`has ${character}`);
    expect(() => build("linux")).not.toThrow();
  },
);

test.each([
  [
    "linux",
    "/home/Jo Doe/.bun/bin/bun",
    "/home/Jo Doe/.config/agy-family-quota",
  ],
  ["linux", "/opt/bun", "/home/O'Brien 'Jr'/agy-family-quota"],
  ["darwin", "/Users/O'Brien/bun", '/Users/a\\b "c" $d/agy-family-quota'],
  [
    "win32",
    String.raw`C:\Users\Jo Doe\.bun\bin\bun.exe`,
    String.raw`C:\Users\Jo Doe\AppData\Roaming\agy-family-quota`,
  ],
  [
    "win32",
    String.raw`C:\Users\O'Brien\bun.exe`,
    String.raw`\\server\O'Brien\agy-family-quota`,
  ],
] as const)(
  "a command written on %s is read back: %s, %s",
  (platform, bunPath, folder) => {
    for (const subcommand of ["stop", "before-turn"] as const) {
      const line = hookCommand({ platform, bunPath, folder, subcommand });

      expect(readHookCommand(line, platform)).toEqual({
        bunPath,
        folder,
        subcommand,
      });
    }
  },
);

test("a command this hook didn't write isn't read", () => {
  const posix = "'/b/bun' --config='/f/bunfig.toml' --no-env-file '/f/hook.js'";
  const windows = String.raw`"C:\b\bun.exe" --config="C:\f\bunfig.toml" --no-env-file "C:\f\hook.js"`;
  expect(readHookCommand(`${posix} stop`, "linux")).toBeDefined();
  expect(readHookCommand(`call ${windows} stop`, "win32")).toBeDefined();

  for (const line of [
    "",
    "notify",
    posix,
    `${posix} upload`,
    `${posix} stop; rm -r /`,
    `call ${posix} stop`,
    `${posix.replace("hook.js", "other.js")} stop`,
    `${posix.replace("/f/bunfig", "/g/bunfig")} stop`,
  ]) {
    expect(readHookCommand(line, "linux")).toBeUndefined();
  }
  for (const line of [
    `${windows} stop`,
    `call ${windows} stop & notify`,
    `call ${windows.replace("C:\\b", "C:\\%b%")} stop`,
    `${posix} stop`,
  ]) {
    expect(readHookCommand(line, "win32")).toBeUndefined();
  }
});
