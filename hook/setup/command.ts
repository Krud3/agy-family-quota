import { posix, win32 } from "node:path";

const POSIX_LINE =
  /^('(?:[^']|'\\'')*') --config='(?:[^']|'\\'')*' --no-env-file ('(?:[^']|'\\'')*') (stop|before-turn)$/;
const WINDOWS_LINE =
  /^call ("[^"%^]*") --config="[^"%^]*" --no-env-file ("[^"%^]*") (stop|before-turn)$/;

export type HookCommand = {
  bunPath: string;
  folder: string;
  subcommand: "stop" | "before-turn";
};

export function hookCommand({
  platform,
  bunPath,
  folder,
  subcommand,
}: HookCommand & { platform: NodeJS.Platform }): string {
  const { join } = platform === "win32" ? win32 : posix;
  const quote = platform === "win32" ? quoteWindows : quotePosix;
  const line = [
    quote(bunPath),
    `--config=${quote(join(folder, "bunfig.toml"))}`,
    "--no-env-file",
    quote(join(folder, "hook.js")),
    subcommand,
  ].join(" ");
  // `cmd /c` drops the first and last quote of a line that starts with one.
  return platform === "win32" ? `call ${line}` : line;
}

/** The inverse of `hookCommand`: nothing for a line it wouldn't write. */
export function readHookCommand(
  line: string,
  platform: NodeJS.Platform,
): HookCommand | undefined {
  const isWindows = platform === "win32";
  const [, bun, hook, subcommand] =
    (isWindows ? WINDOWS_LINE : POSIX_LINE).exec(line) ?? [];
  if (!bun || !hook || !subcommand) return;
  const unquote = (path: string) =>
    isWindows ? path.slice(1, -1) : path.slice(1, -1).replaceAll(`'\\''`, "'");
  const command: HookCommand = {
    bunPath: unquote(bun),
    folder: (isWindows ? win32 : posix).dirname(unquote(hook)),
    subcommand: subcommand === "stop" ? "stop" : "before-turn",
  };
  return hookCommand({ platform, ...command }) === line ? command : undefined;
}

function quotePosix(path: string) {
  return `'${path.replaceAll("'", `'\\''`)}'`;
}

function quoteWindows(path: string) {
  // `call` parses the line a second time, which changes these even inside quotes.
  const unsafe = /[%^]/.exec(path)?.[0];
  if (unsafe) {
    throw new Error(
      `The hook can't run on Windows from a path that has ${unsafe}: ${path}`,
    );
  }
  return `"${path}"`;
}
