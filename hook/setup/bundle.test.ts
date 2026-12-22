import { afterEach, beforeEach, expect, test } from "bun:test";
import {
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  rm,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { bundleHook } from "./bundle.ts";

let folder: string;

beforeEach(async () => {
  folder = await mkdtemp(join(tmpdir(), "agy bundle "));
});

afterEach(async () => {
  await rm(folder, {
    recursive: true,
    force: true,
    maxRetries: 10,
    retryDelay: 200,
  });
});

test("the bundle is one file that runs outside the repo", async () => {
  await bundleHook(folder);

  expect(await readdir(folder)).toEqual(["hook.js"]);
  const result = Bun.spawnSync(
    [process.execPath, join(folder, "hook.js"), "stop"],
    { cwd: folder, stdin: new TextEncoder().encode("") },
  );
  expect(result.stderr.toString()).toBe("");
  expect(result.exitCode).toBe(0);
  expect(JSON.parse(result.stdout.toString())).toEqual({ decision: "stop" });
}, 30_000);

test("the bundle replaces an older one and leaves nothing else", async () => {
  await writeFile(join(folder, "hook.js"), "older");

  await bundleHook(folder);

  expect(await readdir(folder)).toEqual(["hook.js"]);
  expect(await readFile(join(folder, "hook.js"), "utf8")).not.toBe("older");
}, 30_000);

test("a bundle that can't be put in place leaves no temporary file", async () => {
  await mkdir(join(folder, "hook.js", "in the way"), { recursive: true });

  await expect(bundleHook(folder)).rejects.toThrow();

  expect(await readdir(folder)).toEqual(["hook.js"]);
}, 30_000);
