import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const ROOT = join(import.meta.dir, "..");
const VARIABLES = {
  VITE_SUPABASE_URL: "https://sample.supabase.co",
  VITE_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_sample",
};
const TIMEOUT = 60_000;

const temporary = mkdtempSync(join(tmpdir(), "page-build-"));
afterAll(() => rmSync(temporary, { recursive: true, force: true }));

function build(variables: Partial<typeof VARIABLES> = {}) {
  const { exitCode, stdout, stderr } = Bun.spawnSync(
    [process.execPath, "run", "build", "--outDir", join(temporary, "dist")],
    {
      cwd: join(ROOT, "web"),
      env: {
        ...process.env,
        NODE_ENV: "production",
        ...VARIABLES,
        ...variables,
      },
    },
  );
  return { exitCode, output: `${stdout}${stderr}` };
}

describe("the build refuses", () => {
  test.each(Object.keys(VARIABLES))(
    "a missing %s",
    (name) => {
      const { exitCode, output } = build({ [name]: "" });
      expect(exitCode).not.toBe(0);
      expect(output).toContain(`${name} has to be set`);
    },
    TIMEOUT,
  );

  test.each(["sb_secret_sample", "sample-legacy-key"])(
    "a key that isn't publishable, such as %s, without printing it",
    (key) => {
      const { exitCode, output } = build({
        VITE_SUPABASE_PUBLISHABLE_KEY: key,
      });
      expect(exitCode).not.toBe(0);
      expect(output).toContain(
        "VITE_SUPABASE_PUBLISHABLE_KEY has to be a publishable key",
      );
      expect(output).not.toContain(key);
    },
    TIMEOUT,
  );
});

describe("the built page", () => {
  let files: { name: string; text: string }[] = [];

  beforeAll(() => {
    const { exitCode, output } = build();
    if (exitCode !== 0) throw new Error(output);
    const dist = join(temporary, "dist");
    files = readdirSync(dist, { recursive: true, withFileTypes: true })
      .filter((entry) => entry.isFile())
      .map((entry) => ({
        name: entry.name,
        text: readFileSync(join(entry.parentPath, entry.name), "utf8"),
      }));
  }, TIMEOUT);

  const filesWith = (pattern: string | RegExp) =>
    files.filter(({ text }) => text.match(pattern)).map(({ name }) => name);

  test("is the whole page", () => {
    expect(filesWith(VARIABLES.VITE_SUPABASE_URL)).not.toEqual([]);
    for (const extension of [".html", ".js", ".css", ".woff2"]) {
      expect(files.some(({ name }) => name.endsWith(extension))).toBe(true);
    }
  });

  test("has no trace of the development sign-in", () => {
    const sample = readFileSync(join(ROOT, "supabase/sample.sql"), "utf8");
    const password = /sample_password constant text := '([^']+)'/.exec(
      sample,
    )?.[1];
    if (!password)
      throw new Error("supabase/sample.sql has no sample password");

    expect(filesWith("Development sign-in")).toEqual([]);
    expect(filesWith(password)).toEqual([]);
  });

  test("inlines no font or image, which the content policy would block", () => {
    expect(filesWith(/data:[\w/+.-]+(?:;base64,|,%3c)/i)).toEqual([]);
  });
});
