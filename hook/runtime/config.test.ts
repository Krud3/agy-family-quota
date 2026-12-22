import { afterEach, beforeEach, expect, test } from "bun:test";
import {
  chmodSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  configFolder,
  folderPaths,
  readConfig,
  writeConfig,
} from "./config.ts";

const CONFIG = {
  url: "https://example.supabase.co",
  publishable_key: "sb_publishable_example",
  device_key: "example-device-key",
  agy_path: "/opt/agy/bin/agy",
};

let temporary: string;
let folder: string;

beforeEach(() => {
  temporary = mkdtempSync(join(tmpdir(), "agy config "));
  folder = join(temporary, "nested", "agy-family-quota");
});

afterEach(() => {
  rmSync(temporary, { recursive: true, force: true });
});

const permissions = (path: string) => statSync(path).mode & 0o777;

test("The file's permissions: only the member's user can read the saved key", () => {
  writeConfig(folder, CONFIG);

  expect(readConfig(folder)).toEqual(CONFIG);
  if (process.platform !== "win32") {
    expect(permissions(folderPaths(folder).config)).toBe(0o600);
    expect(permissions(folder)).toBe(0o700);
  }
});

test("The file's permissions: a folder and a file others could read are closed", () => {
  mkdirSync(folder, { recursive: true });
  writeFileSync(folderPaths(folder).config, "{}");
  chmodSync(folder, 0o755);
  chmodSync(folderPaths(folder).config, 0o644);

  writeConfig(folder, CONFIG);

  expect(readConfig(folder)).toEqual(CONFIG);
  if (process.platform !== "win32") {
    expect(permissions(folderPaths(folder).config)).toBe(0o600);
    expect(permissions(folder)).toBe(0o700);
  }
});

test("saving again replaces the data and leaves no other file", () => {
  writeConfig(folder, CONFIG);
  writeConfig(folder, { ...CONFIG, device_key: "another-key", agy_path: null });

  expect(readConfig(folder)).toEqual({
    ...CONFIG,
    device_key: "another-key",
    agy_path: null,
  });
  expect(readdirSync(folder)).toEqual(["config.json"]);
});

test("the file has the names the design gives", () => {
  writeConfig(folder, CONFIG);

  expect(JSON.parse(readFileSync(join(folder, "config.json"), "utf8"))).toEqual(
    CONFIG,
  );
});

test("there is no saved data without a file", () => {
  expect(readConfig(folder)).toBeNull();
});

test.each([
  "{",
  "null",
  "[]",
  '{"url":"https://example.supabase.co"}',
  '{"url":1,"publishable_key":"a","device_key":"b","agy_path":null}',
])("damaged data counts as none: %s", (content) => {
  mkdirSync(folder, { recursive: true });
  writeFileSync(join(folder, "config.json"), content);

  expect(readConfig(folder)).toBeNull();
});

test("the folder on each system", () => {
  const home = "/home/ana maria";
  expect(configFolder({ platform: "linux", env: {}, home })).toBe(
    "/home/ana maria/.config/agy-family-quota",
  );
  expect(
    configFolder({ platform: "darwin", env: {}, home: "/Users/ana" }),
  ).toBe("/Users/ana/.config/agy-family-quota");
  expect(
    configFolder({
      platform: "linux",
      env: { XDG_CONFIG_HOME: "/data/config" },
      home,
    }),
  ).toBe("/data/config/agy-family-quota");
  expect(
    configFolder({
      platform: "win32",
      env: { APPDATA: "C:\\Users\\Ana Maria\\AppData\\Roaming" },
      home: "C:\\Users\\Ana Maria",
    }),
  ).toBe("C:\\Users\\Ana Maria\\AppData\\Roaming\\agy-family-quota");
});

test("a variable that is empty or not a full path isn't used", () => {
  for (const value of ["", "relative/config"]) {
    expect(
      configFolder({
        platform: "linux",
        env: { XDG_CONFIG_HOME: value },
        home: "/home/ana",
      }),
    ).toBe("/home/ana/.config/agy-family-quota");
  }
  expect(
    configFolder({ platform: "win32", env: {}, home: "C:\\Users\\Ana" }),
  ).toBe("C:\\Users\\Ana\\AppData\\Roaming\\agy-family-quota");
});

test("the folder's files", () => {
  expect(folderPaths(folder)).toEqual({
    config: join(folder, "config.json"),
    hook: join(folder, "hook.js"),
    bunfig: join(folder, "bunfig.toml"),
    state: join(folder, "state.sqlite"),
  });
});
