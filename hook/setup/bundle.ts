import { renameSync, rmSync } from "node:fs";
import { join } from "node:path";
import { folderPaths } from "../runtime/config.ts";

const ENTRY = join(import.meta.dir, "..", "runtime", "main.ts");

/** Builds the runtime into the folder's `hook.js`, in one file. The folder has to exist. */
export async function bundleHook(folder: string): Promise<void> {
  const { outputs } = await Bun.build({ entrypoints: [ENTRY], target: "bun" });
  const [output] = outputs;
  if (!output || outputs.length > 1) {
    throw new Error("The hook didn't build into one file");
  }
  const { hook } = folderPaths(folder);
  const temporary = `${hook}.${crypto.randomUUID()}.tmp`;
  try {
    await Bun.write(temporary, output);
    renameSync(temporary, hook);
  } catch (error) {
    rmSync(temporary, { force: true });
    throw error;
  }
}
