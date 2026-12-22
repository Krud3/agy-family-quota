import type { Config } from "./config.ts";
import type { Report, Store, UsageWarning } from "./store.ts";

const TIME_LIMIT_MS = 15_000;
const INVALID_REPORT = "22023";
const INVALID_KEY = "28000";

export type Project = Pick<Config, "url" | "publishable_key" | "device_key">;

export type Answer =
  | { outcome: "accepted"; warnings: UsageWarning[] }
  | { outcome: "invalid" | "key_refused" | "unreached"; message: string };

/** Sends one report and says what the answer means. It never throws, and its messages never carry the server's text or a key. */
export async function sendReport(
  { url, publishable_key, device_key }: Project,
  report: Report,
  timeLimitMs = TIME_LIMIT_MS,
): Promise<Answer> {
  let status: number | null = null;
  try {
    const response = await fetch(
      `${url.replace(/\/+$/, "")}/rest/v1/rpc/report_usage`,
      {
        method: "POST",
        headers: {
          apikey: publishable_key,
          "content-type": "application/json",
        },
        body: JSON.stringify({ device_key, report }),
        redirect: "error",
        signal: AbortSignal.timeout(timeLimitMs),
      },
    );
    status = response.status;
    return readAnswer(response, await response.json());
  } catch {
    return unreached(status);
  }
}

/** Sends the waiting reports, oldest first, until one can't be delivered. */
export async function sendWaitingReports(
  store: Store,
  project: Project,
  now: () => Date,
  timeLimitMs = TIME_LIMIT_MS,
): Promise<void> {
  for (const report of store.waitingReports()) {
    const answer = await sendReport(project, report, timeLimitMs);
    if (answer.outcome === "accepted") {
      store.markSent(report.report_id, answer.warnings, now());
    } else if (answer.outcome === "invalid") {
      store.markRefused(report.report_id, answer.message, now());
    } else {
      store.recordError(answer.message, now());
      return;
    }
  }
}

function readAnswer({ ok, status }: Response, body: unknown): Answer {
  if (!isRecord(body)) return unreached(status);
  if (ok) {
    return Array.isArray(body.warnings)
      ? { outcome: "accepted", warnings: body.warnings.flatMap(readWarning) }
      : unreached(status);
  }
  switch (body.code) {
    case INVALID_REPORT:
      return {
        outcome: "invalid",
        message: "The database refused a report as invalid",
      };
    case INVALID_KEY:
      return {
        outcome: "key_refused",
        message: "The database refused the device key",
      };
    default:
      return unreached(status);
  }
}

function unreached(status: number | null): Answer {
  const detail = status === null ? "" : ` (HTTP ${status})`;
  return {
    outcome: "unreached",
    message: `No usable answer from the project's address${detail}`,
  };
}

function readWarning(value: unknown): UsageWarning[] {
  if (!isRecord(value)) return [];
  const { group, kind, used, share, remaining } = value;
  if (group !== "gemini" && group !== "claude_gpt") return [];
  if (kind === "family_15") {
    return isAmount(remaining) ? [{ group, kind, remaining }] : [];
  }
  if (kind !== "share_80" && kind !== "share_100") return [];
  return isAmount(used) && isAmount(share)
    ? [{ group, kind, used, share }]
    : [];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isAmount(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0;
}
