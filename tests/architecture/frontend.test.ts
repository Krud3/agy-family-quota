import { expect, test } from "bun:test";
import { join } from "node:path";
import { bare, imports, inside, listed, resolver, sources } from "./imports";

const ROOT = join(import.meta.dir, "../..");
const FRONTEND = join(ROOT, "web/src");
const LAYERS: Record<Layer, string> = {
  app: "app",
  pages: "pages",
  widgets: "widgets",
  features: "features",
  entities: "entities",
  shared: "shared",
};
const EXCEPTIONS: string[] = [];
const KNOWN_VIOLATIONS: string[] = [];
const SHARED_GENERIC: string[] = [
  "api/client",
  "api/database.types",
  "api/refused",
  "brand/AntigravityIcon",
  "brand/BrandImage",
  "brand/GoogleIcon",
  "i18n/LanguageSwitch",
  "i18n/format",
  "i18n/language",
  "i18n/saved-choice",
  "loading/Loading",
  "loading/LoadingFailed",
  "loading/texts",
  "loading/use-load",
  "particles/Particles",
  "particles/field",
  "routing/Link",
  "routing/address",
  "theme/LookSwitch",
  "theme/look",
  "ui/Bar",
  "ui/Button",
  "ui/ErrorMessage",
  "ui/Field",
  "ui/PageTitle",
  "ui/Panel",
  "ui/Row",
  "ui/StatusMark",
  "ui/shapes",
];
const SHARED_BUSINESS: string[] = [];
const TSCONFIG = join(ROOT, "web/tsconfig.json");

type Layer = "app" | "pages" | "widgets" | "features" | "entities" | "shared";
const TOP_TO_BOTTOM: Layer[] = [
  "app",
  "pages",
  "widgets",
  "features",
  "entities",
  "shared",
];
const SLICED: Layer[] = ["pages", "widgets", "features", "entities"];

type Place = { layer: Layer; unit: string; rest: string[] };

const resolveImport = await resolver(TSCONFIG);
const exception = (rel: string) => listed(EXCEPTIONS.map(bare), bare(rel));
const publicApi = (rest: string[]) =>
  rest.length === 0 || (rest.length === 1 && bare(rest[0] ?? "") === "index");

function placeOf(rel: string): Place | undefined {
  const [folder, unit, ...rest] = rel.split("/");
  const layer = TOP_TO_BOTTOM.find((name) => LAYERS[name] === folder);
  return layer === undefined || !unit
    ? undefined
    : { layer, unit: `${folder}/${unit}`, rest };
}

function filePlaceOf(rel: string): Place | undefined {
  const place = placeOf(rel);
  if (place === undefined || place.rest.length === 0) return undefined;
  const inSegment =
    !SLICED.includes(place.layer) ||
    place.rest.length > 1 ||
    bare(place.rest[0] ?? "") === "index";
  return inSegment ? place : undefined;
}

function violation(
  from: Place,
  file: string,
  specifier: string,
): string | undefined {
  const target = resolveImport(file, specifier);
  const rel = target === undefined ? undefined : inside(FRONTEND, target);
  if (rel === undefined || exception(rel)) return undefined;
  const path = bare(rel);
  const to = placeOf(path);
  if (to === undefined) return `${path}, outside every layer`;
  if (to.unit === from.unit) return undefined;
  const below =
    TOP_TO_BOTTOM.indexOf(to.layer) - TOP_TO_BOTTOM.indexOf(from.layer);
  if (below < 0) return `${path}, a higher layer`;
  if (below === 0 && SLICED.includes(from.layer)) {
    const [marker, importer, ...more] = to.rest;
    const crossImport =
      from.layer === "entities" &&
      marker === "@x" &&
      more.length === 0 &&
      bare(importer ?? "") === from.unit.split("/")[1];
    return crossImport ? undefined : `${path}, a slice on the same layer`;
  }
  return publicApi(to.rest) ? undefined : `${path}, past its public API`;
}

const frontend = sources(ROOT, FRONTEND);

const found = frontend.flatMap(({ path, rel, shown }) => {
  const from = filePlaceOf(rel);
  if (from === undefined) return [];
  return imports(path).flatMap(({ specifier, line }) => {
    const reason = violation(from, path, specifier);
    if (reason === undefined) return [];
    return [
      {
        key: `${shown} → "${specifier}"`,
        text: `${shown}:${line}: ${from.unit} → ${reason} ("${specifier}")`,
        shown,
        line,
      },
    ];
  });
});
found.sort((a, b) => a.shown.localeCompare(b.shown) || a.line - b.line);

test("every frontend file sits in a layer, and in a slice and a segment where the layer has them", () => {
  const outside = frontend
    .filter(({ rel }) => filePlaceOf(rel) === undefined && !exception(rel))
    .map(({ shown }) => shown);
  expect(outside).toEqual([]);
});

test("imports follow the import rule and the public APIs", () => {
  expect(
    found
      .filter(({ key }) => !KNOWN_VIOLATIONS.includes(key))
      .map(({ text }) => text),
  ).toEqual([]);
});

test("every listed violation still happens", () => {
  expect(
    KNOWN_VIOLATIONS.filter((key) => !found.some((entry) => entry.key === key)),
  ).toEqual([]);
});

const sharedModules = (() => {
  const bySegment = new Map<string, Set<string>>();
  for (const { rel } of frontend) {
    const [folder, segment, entry, ...rest] = rel.split("/");
    if (folder !== LAYERS.shared || !segment || !entry || exception(rel))
      continue;
    const modules = bySegment.get(segment) ?? new Set<string>();
    bySegment.set(segment, modules);
    if (rest.length > 0) modules.add(`${segment}/${entry}`);
    else if (bare(entry) !== "index") modules.add(`${segment}/${bare(entry)}`);
  }
  return [...bySegment]
    .flatMap(([segment, modules]) =>
      modules.size === 0 ? [segment] : [...modules],
    )
    .sort();
})();

test("every module of shared is listed once, as generic or business", () => {
  const shown = (name: string) => `${LAYERS.shared}/${name}`;
  const unlisted = sharedModules
    .filter(
      (name) =>
        !SHARED_GENERIC.includes(name) && !SHARED_BUSINESS.includes(name),
    )
    .map(
      (name) =>
        `${shown(name)} is on neither SHARED_GENERIC nor SHARED_BUSINESS`,
    );
  const both = SHARED_GENERIC.filter((name) =>
    SHARED_BUSINESS.includes(name),
  ).map(
    (name) => `${shown(name)} is on both SHARED_GENERIC and SHARED_BUSINESS`,
  );
  expect([...unlisted, ...both]).toEqual([]);
});

test("every listed module of shared still exists", () => {
  const gone = (list: string[], name: string) =>
    list
      .filter((entry) => !sharedModules.includes(entry))
      .map(
        (entry) =>
          `${name} lists ${LAYERS.shared}/${entry}, which no longer exists`,
      );
  expect([
    ...gone(SHARED_GENERIC, "SHARED_GENERIC"),
    ...gone(SHARED_BUSINESS, "SHARED_BUSINESS"),
  ]).toEqual([]);
});
