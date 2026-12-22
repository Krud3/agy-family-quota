import { posix, win32 } from "node:path";

export function hookCommand({
  platform,
  bunPath,
  folder,
  subcommand,
}: {
  platform: NodeJS.Platform;
  bunPath: string;
  folder: string;
  subcommand: "stop" | "before-turn";
}): string {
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

function quotePosix(path: string) {
  return `'${path.replaceAll("'", `'\\''`)}'`;
}

function quoteWindows(path: string) {
  return `"${path}"`;
}
