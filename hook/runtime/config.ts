import {
  chmodSync,
  mkdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { join, posix, win32 } from "node:path";

const FOLDER_NAME = "agy-family-quota";

export type Config = {
  url: string;
  publishable_key: string;
  device_key: string;
  agy_path: string | null;
};

export type Machine = {
  platform: NodeJS.Platform;
  env: Record<string, string | undefined>;
  home: string;
};

export function configFolder({ platform, env, home }: Machine): string {
  if (platform === "win32") {
    const base = env.APPDATA;
    return win32.join(
      base && win32.isAbsolute(base)
        ? base
        : win32.join(home, "AppData", "Roaming"),
      FOLDER_NAME,
    );
  }
  const base = env.XDG_CONFIG_HOME;
  return posix.join(
    base && posix.isAbsolute(base) ? base : posix.join(home, ".config"),
    FOLDER_NAME,
  );
}

export function folderPaths(folder: string) {
  return {
    config: join(folder, "config.json"),
    hook: join(folder, "hook.js"),
    bunfig: join(folder, "bunfig.toml"),
    state: join(folder, "state.sqlite"),
  };
}

/** The saved data, or `null` when there is none or it is damaged. */
export function readConfig(folder: string): Config | null {
  let content: string;
  try {
    content = readFileSync(folderPaths(folder).config, "utf8");
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "ENOENT") {
      return null;
    }
    throw error;
  }
  try {
    const value: unknown = JSON.parse(content);
    return isConfig(value) ? value : null;
  } catch {
    return null;
  }
}

/** Creates the folder if it's missing, and leaves it and the file readable only by the user. */
export function writeConfig(folder: string, config: Config): void {
  mkdirSync(folder, { recursive: true, mode: 0o700 });
  chmodSync(folder, 0o700);
  const { config: path } = folderPaths(folder);
  const temporary = `${path}.${crypto.randomUUID()}.tmp`;
  try {
    writeFileSync(temporary, `${JSON.stringify(config, null, 2)}\n`, {
      mode: 0o600,
      flag: "wx",
    });
    renameSync(temporary, path);
  } catch (error) {
    rmSync(temporary, { force: true });
    throw error;
  }
}

function isConfig(value: unknown): value is Config {
  return (
    typeof value === "object" &&
    value !== null &&
    "url" in value &&
    typeof value.url === "string" &&
    "publishable_key" in value &&
    typeof value.publishable_key === "string" &&
    "device_key" in value &&
    typeof value.device_key === "string" &&
    "agy_path" in value &&
    (value.agy_path === null || typeof value.agy_path === "string")
  );
}
