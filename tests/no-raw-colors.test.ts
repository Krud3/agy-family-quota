import { expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";

const SOURCE = join(import.meta.dir, "../web/src");
const THEME = join(SOURCE, "shared/theme");
const STYLED = /\.(?:[cm]?[jt]sx?|css|scss)$/;
const RAW_COLOR = [
  /#(?:[0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{3,4})(?![0-9a-zA-Z])/,
  /\b(?:rgba?|hsla?)\(/,
];

function files(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return path === THEME ? [] : files(path);
    return STYLED.test(entry.name) ? [path] : [];
  });
}

test("no raw colors outside the theme", () => {
  const found = files(SOURCE).flatMap((file) =>
    readFileSync(file, "utf8")
      .split("\n")
      .flatMap((line, index) =>
        RAW_COLOR.some((pattern) => pattern.test(line))
          ? [`${relative(SOURCE, file)}:${index + 1}: ${line.trim()}`]
          : [],
      ),
  );
  expect(found).toEqual([]);
});
