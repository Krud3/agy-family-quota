import { readdirSync, readFileSync, realpathSync, statSync } from "node:fs";
import { join } from "node:path";
import type { Cursor, Quota, Store, UsageEntry } from "./store.ts";

const TRANSCRIPT_IN_CONVERSATION = join(
  ".system_generated",
  "logs",
  "transcript_full.jsonl",
);
const NEWLINE = 0x0a;
const HOUR_MS = 60 * 60 * 1_000;
const MAX_ENTRIES = 50;
const MAX_TOKENS = 1_000_000_000;
const MODEL = /^[^\0\p{Surrogate}]{1,100}$/u;
const TIME =
  /^(\d{4}-\d{2}-\d{2})T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-](?:0\d|1[0-5]):[0-5]\d)$/;

type Position = NonNullable<Cursor["last"]>;

type Reply = Position & Omit<UsageEntry, "used_at">;

/**
 * The transcripts of every conversation next to the given one, or only the given one when its path
 * doesn't have the conversation's folder. The same file always gets the same path.
 */
export function listTranscripts(
  transcriptPath: string,
  conversationId: string,
): string[] {
  const conversations = conversationsFolder(transcriptPath, conversationId);
  try {
    if (conversations === null) return [realpathSync(transcriptPath)];
    const folder = realpathSync(conversations);
    return readdirSync(folder)
      .map((name) => join(folder, name, TRANSCRIPT_IN_CONVERSATION))
      .filter((path) => fileStats(path) !== null);
  } catch {
    return [];
  }
}

/** Whether any transcript has to be read. It only reads, and opens none of them. */
export function hasChanges(store: Store, transcripts: string[]): boolean {
  const installedAt = store.installedAt();
  return (
    installedAt !== null &&
    transcripts.some((path) =>
      isChanged(path, store.cursor(path), installedAt.getTime()),
    )
  );
}

/**
 * Queues the reports of the replies not counted before, with the quota in the last one, and moves
 * the cursors, all in one transaction. Without new replies it queues none.
 */
export function collect(
  store: Store,
  transcripts: string[],
  quota?: Quota,
): void {
  store.transaction(() => {
    if (quota) store.saveWeekEnds(quota.limits);
    const installedAt = store.installedAt()?.getTime();
    if (installedAt === undefined) return;

    const entries = addUp(
      transcripts.flatMap((path) => takeNewReplies(store, path, installedAt)),
    );
    for (let start = 0; start < entries.length; start += MAX_ENTRIES) {
      const end = start + MAX_ENTRIES;
      store.queueReport({
        report_id: crypto.randomUUID(),
        usage: entries.slice(start, end),
        ...(quota && end >= entries.length ? { quota } : {}),
      });
    }
  });
}

function takeNewReplies(
  store: Store,
  path: string,
  installedAt: number,
): Reply[] {
  const cursor = store.cursor(path);
  if (!isChanged(path, cursor, installedAt)) return [];
  const content = readCompleteLines(path);
  if (content === null) return [];
  const last = cursor?.last ?? null;
  const replies = newReplies(
    content.lines.map(parseReply).filter((reply) => reply !== null),
    last,
    installedAt,
  );
  store.moveCursor(path, {
    size: content.size,
    last: replies.at(-1) ?? last,
  });
  return replies;
}

function newReplies(
  replies: Reply[],
  last: Position | null,
  installedAt: number,
): Reply[] {
  if (last === null) {
    return replies.filter(
      (reply) => Date.parse(reply.created_at) >= installedAt,
    );
  }
  const counted = replies.findLastIndex(
    (reply) =>
      reply.created_at === last.created_at &&
      reply.step_index === last.step_index,
  );
  return counted === -1
    ? replies.filter((reply) => comparePositions(reply, last) > 0)
    : replies.slice(counted + 1);
}

function conversationsFolder(
  transcriptPath: string,
  conversationId: string,
): string | null {
  if (conversationId === "") return null;
  const segments = transcriptPath.split(/[\\/]/);
  const index = segments.lastIndexOf(conversationId);
  if (index < 1) return null;
  return transcriptPath.slice(0, segments.slice(0, index).join("/").length + 1);
}

function fileStats(path: string) {
  try {
    const stats = statSync(path);
    return stats.isFile() ? stats : null;
  } catch {
    return null;
  }
}

function isChanged(
  path: string,
  cursor: Cursor | null,
  installedAt: number,
): boolean {
  const stats = fileStats(path);
  if (stats === null) return false;
  return cursor ? stats.size !== cursor.size : stats.mtimeMs >= installedAt;
}

function readCompleteLines(
  path: string,
): { size: number; lines: string[] } | null {
  try {
    const content = readFileSync(path);
    const end = content.lastIndexOf(NEWLINE) + 1;
    return {
      size: content.length,
      lines: content.toString("utf8", 0, end).split("\n"),
    };
  } catch {
    return null;
  }
}

function parseReply(line: string): Reply | null {
  let value: unknown;
  try {
    value = JSON.parse(line);
  } catch {
    return null;
  }
  if (
    typeof value !== "object" ||
    value === null ||
    !("type" in value && value.type === "PLANNER_RESPONSE") ||
    !("created_at" in value && isTime(value.created_at)) ||
    !("step_index" in value && isWholeNumber(value.step_index)) ||
    !("model" in value && isModel(value.model)) ||
    !("input_tokens" in value && isTokenCount(value.input_tokens)) ||
    !("cache_read_tokens" in value && isTokenCount(value.cache_read_tokens)) ||
    !("output_tokens" in value && isTokenCount(value.output_tokens))
  ) {
    return null;
  }
  return {
    created_at: value.created_at,
    step_index: value.step_index,
    model: value.model,
    input_tokens: value.input_tokens,
    cached_tokens: value.cache_read_tokens,
    output_tokens: value.output_tokens,
  };
}

function isTime(value: unknown): value is string {
  if (typeof value !== "string") return false;
  const day = TIME.exec(value)?.[1];
  return (
    day !== undefined && !Number.isNaN(Date.parse(value)) && isRealDay(day)
  );
}

function isRealDay(day: string): boolean {
  const time = Date.parse(`${day}T00:00:00Z`);
  return !Number.isNaN(time) && new Date(time).toISOString().startsWith(day);
}

function isWholeNumber(value: unknown): value is number {
  return Number.isSafeInteger(value);
}

function isModel(value: unknown): value is string {
  return typeof value === "string" && MODEL.test(value);
}

function isTokenCount(value: unknown): value is number {
  return isWholeNumber(value) && value >= 0 && value <= MAX_TOKENS;
}

function comparePositions(a: Position, b: Position): number {
  return (
    Date.parse(a.created_at) - Date.parse(b.created_at) ||
    a.step_index - b.step_index
  );
}

function addUp(replies: Reply[]): UsageEntry[] {
  const entries: UsageEntry[] = [];
  const latest = new Map<string, UsageEntry>();
  for (const { created_at, step_index: _, ...use } of replies.toSorted(
    comparePositions,
  )) {
    const key = `${Math.floor(Date.parse(created_at) / HOUR_MS)} ${use.model}`;
    const entry = latest.get(key);
    if (entry && fitsIn(entry, use)) {
      entry.used_at = created_at;
      entry.input_tokens += use.input_tokens;
      entry.cached_tokens += use.cached_tokens;
      entry.output_tokens += use.output_tokens;
    } else {
      const added = { ...use, used_at: created_at };
      entries.push(added);
      latest.set(key, added);
    }
  }
  return entries;
}

function fitsIn(entry: UsageEntry, use: Omit<UsageEntry, "used_at">): boolean {
  return (
    entry.input_tokens + use.input_tokens <= MAX_TOKENS &&
    entry.cached_tokens + use.cached_tokens <= MAX_TOKENS &&
    entry.output_tokens + use.output_tokens <= MAX_TOKENS
  );
}
