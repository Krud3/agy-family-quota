import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";

export type Source = { path: string; rel: string; shown: string };
export type Import = { specifier: string; line: number };
export type Resolve = (file: string, specifier: string) => string | undefined;

const SOURCE = /\.[cm]?[jt]sx?$/;
const TEST = /\.(?:test|spec)\.[cm]?[jt]sx?$/;
const IMPORTS = [
  /\b(?:import|export)\s+(?:[^'"`;]*?\bfrom\s*)?(["'])([^"'\n]+)\1/g,
  /\b(?:import|require)\s*\(\s*(["'])([^"'\n]+)\1\s*\)/g,
];

export const posix = (path: string) => path.split(sep).join("/");
export const bare = (path: string) => path.replace(SOURCE, "");
export const listed = (entries: string[], rel: string) =>
  entries.some((entry) => rel === entry || rel.startsWith(`${entry}/`));

export function inside(dir: string, path: string): string | undefined {
  const rel = posix(relative(dir, path));
  return rel === "" || rel.startsWith("../") || rel === ".." ? undefined : rel;
}

function files(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    if (entry.name === "node_modules" || entry.name.startsWith(".")) return [];
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return files(path);
    return SOURCE.test(entry.name) ? [path] : [];
  });
}

export function sources(root: string, dir: string): Source[] {
  return files(dir)
    .map((path) => ({
      path,
      rel: posix(relative(dir, path)),
      shown: posix(relative(root, path)),
    }))
    .filter(
      ({ rel }) => !TEST.test(rel) && !rel.split("/").includes("__tests__"),
    );
}

export function imports(path: string): Import[] {
  const text = readFileSync(path, "utf8");
  return IMPORTS.flatMap((pattern) =>
    [...text.matchAll(pattern)].map((match) => {
      const specifier = match[2] ?? "";
      const line = text
        .slice(0, (match.index ?? 0) + match[0].lastIndexOf(specifier))
        .split("\n").length;
      return { specifier, line };
    }),
  ).sort((a, b) => a.line - b.line);
}

type Alias = {
  prefix: string;
  suffix: string;
  wildcard: boolean;
  target: string;
};

export async function resolver(tsconfigPath: string): Promise<Resolve> {
  const tsconfig = existsSync(tsconfigPath)
    ? (await import(tsconfigPath)).default
    : {};
  const base = resolve(
    dirname(tsconfigPath),
    tsconfig.compilerOptions?.baseUrl ?? ".",
  );
  const aliases: Alias[] = Object.entries<string[]>(
    tsconfig.compilerOptions?.paths ?? {},
  ).map(([pattern, targets]) => {
    const [prefix = "", suffix = ""] = pattern.split("*");
    return {
      prefix,
      suffix,
      wildcard: pattern.includes("*"),
      target: resolve(base, targets[0] ?? ""),
    };
  });

  function alias(specifier: string): string | undefined {
    const best = aliases
      .filter(({ prefix, suffix, wildcard }) =>
        wildcard
          ? specifier.length >= prefix.length + suffix.length &&
            specifier.startsWith(prefix) &&
            specifier.endsWith(suffix)
          : specifier === prefix,
      )
      .sort((a, b) => b.prefix.length - a.prefix.length)[0];
    if (!best) return undefined;
    return best.wildcard
      ? best.target.replace(
          "*",
          specifier.slice(
            best.prefix.length,
            specifier.length - best.suffix.length,
          ),
        )
      : best.target;
  }

  return (file, specifier) => {
    if (specifier.startsWith(".")) return resolve(dirname(file), specifier);
    if (specifier.startsWith("/")) return specifier;
    return alias(specifier);
  };
}
