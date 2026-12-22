import { existsSync } from "node:fs";
import { collect, hasChanges, listTranscripts } from "./collect.ts";
import { folderPaths, readConfig } from "./config.ts";
import { readQuota } from "./quota.ts";
import { sendWaitingReports } from "./send.ts";
import { openStore } from "./store.ts";

/** Set for the processes an upload starts, so that `agy` running the hook doesn't start another upload. */
export const UPLOAD_MARK = "AGY_FAMILY_QUOTA_UPLOAD";

const LAST_LINE_WAIT_MS = 2_000;

/** Counts the new replies, reads the quota and sends the waiting reports. */
export async function upload({
  folder,
  transcriptPath,
  conversationId,
  env,
  platform,
  now,
  waitMs = LAST_LINE_WAIT_MS,
}: {
  folder: string;
  transcriptPath: string;
  conversationId: string;
  env: Record<string, string | undefined>;
  platform: NodeJS.Platform;
  now: () => Date;
  waitMs?: number;
}): Promise<void> {
  await Bun.sleep(waitMs);
  const config = readConfig(folder);
  if (!config || !existsSync(folderPaths(folder).state)) return;
  const store = openStore(folder);
  try {
    const transcripts = listTranscripts(transcriptPath, conversationId);
    if (
      !hasChanges(store, transcripts) &&
      store.waitingReports().length === 0
    ) {
      return;
    }
    const quota = await readQuota({
      env: { ...env, [UPLOAD_MARK]: "1" },
      platform,
      agyPath: config.agy_path ?? undefined,
      cwd: folder,
      now,
    });
    collect(store, transcripts, quota);
    await sendWaitingReports(store, config, now);
  } finally {
    store.close();
  }
}
