import { expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { refusals } from "../web/src/entities/gift/config/refusals";

const MIGRATIONS = join(import.meta.dir, "../supabase/migrations");
const CALLED_BY_THE_PAGE = [
  "public.request_gift",
  "public.answer_gift",
  "public.cancel_gift",
];
const REFUSAL_CODES = ["22023", "42501"];

const FUNCTION =
  /\bcreate\s+(?:or\s+replace\s+)?function\s+([\w.]+)\s*\([\s\S]*?\bas\s+(\$\w*\$)([\s\S]*?)\2/gi;
const RAISE = /\braise\s+exception\b/gi;
const FIXED_RAISE =
  /\braise\s+exception\s+'((?:[^']|'')*)'\s+using\s+errcode\s*=\s*'(\w+)'\s*;/gi;

const latestBodies = new Map<string, string>();
for (const file of readdirSync(MIGRATIONS).sort()) {
  const sql = readFileSync(join(MIGRATIONS, file), "utf8");
  for (const [, name = "", , body = ""] of sql
    .replace(/^\s*--.*$/gm, "")
    .matchAll(FUNCTION)) {
    latestBodies.set(name, body);
  }
}

function withCalled(name: string, seen = new Set<string>()): Set<string> {
  if (seen.has(name)) return seen;
  seen.add(name);
  const body = latestBodies.get(name) ?? "";
  for (const other of latestBodies.keys()) {
    if (body.includes(`${other}(`)) withCalled(other, seen);
  }
  return seen;
}

const bodiesOf = (name: string) =>
  [...withCalled(name)].map((called) => latestBodies.get(called) ?? "");

const raisedBy = (name: string) =>
  bodiesOf(name)
    .flatMap((body) => [...body.matchAll(FIXED_RAISE)])
    .filter(([, , code = ""]) => REFUSAL_CODES.includes(code))
    .map(([, message = ""]) => message.replaceAll("''", "'"));

const messages = new Set(CALLED_BY_THE_PAGE.flatMap(raisedBy));

test.each(CALLED_BY_THE_PAGE)("the refusals of %s are found", (name) => {
  expect(latestBodies.has(name)).toBe(true);
  expect(raisedBy(name)).toContain("Only an active member can use gifts");
  expect(raisedBy(name).length).toBeGreaterThan(1);
});

test("every exception the gifts raise has a fixed message and a code", () => {
  for (const body of CALLED_BY_THE_PAGE.flatMap(bodiesOf)) {
    expect([...body.matchAll(FIXED_RAISE)].length).toBe(
      [...body.matchAll(RAISE)].length,
    );
  }
  expect([...messages].filter((message) => message.includes("%"))).toEqual([]);
});

test("every refusal has its text, and every text its refusal", () => {
  expect(Object.keys(refusals.en).sort()).toEqual([...messages].sort());
  expect(Object.keys(refusals.es).sort()).toEqual([...messages].sort());
});
