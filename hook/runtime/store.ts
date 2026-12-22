import { Database } from "bun:sqlite";
import { folderPaths } from "./config.ts";

const BUSY_TIMEOUT_MS = 5_000;
const WEEK_MS = 7 * 24 * 60 * 60 * 1_000;
const SCHEMA_VERSION = 1;
const SCHEMA = `
  create table facts (
    name text primary key,
    at integer not null,
    message text
  ) strict;
  create table cursors (
    transcript text primary key,
    size integer not null,
    last_created_at text,
    last_step_index integer
  ) strict;
  create table reports (
    position integer primary key,
    report_id text not null unique,
    body text not null,
    refused integer not null default 0
  ) strict;
  create table week_ends (
    quota_group text primary key,
    ends_at integer not null
  ) strict;
  create table warnings (
    position integer primary key,
    quota_group text not null,
    body text not null,
    arrived_at integer not null,
    expires_at integer not null
  ) strict;
`;

export type QuotaGroup = "gemini" | "claude_gpt";

export type UsageEntry = {
  model: string;
  used_at: string;
  input_tokens: number;
  cached_tokens: number;
  output_tokens: number;
};

export type QuotaLimit = {
  group: QuotaGroup;
  window: "weekly" | "5h";
  remaining: number;
  resets_at?: string;
};

export type Quota = { read_at: string; limits: QuotaLimit[] };

export type Report = {
  report_id: string;
  usage?: UsageEntry[];
  quota?: Quota;
};

export type UsageWarning =
  | {
      group: QuotaGroup;
      kind: "share_80" | "share_100";
      used: number;
      share: number;
    }
  | { group: QuotaGroup; kind: "family_15"; remaining: number };

export type Cursor = {
  size: number;
  last: { created_at: string; step_index: number } | null;
};

export type Status = {
  waiting: number;
  refused: number;
  lastSuccess: Date | null;
  lastError: { at: Date; message: string } | null;
};

export type Store = ReturnType<typeof openStore>;

type Fact = { at: number; message: string | null };

/** Opens the folder's database, creating it if it's missing. The folder has to exist. */
export function openStore(folder: string) {
  const db = new Database(folderPaths(folder).state, {
    create: true,
    strict: true,
  });
  try {
    db.run(`pragma busy_timeout = ${BUSY_TIMEOUT_MS}`);
    prepareSchema(db);
  } catch (error) {
    db.close(true);
    throw error;
  }

  const transaction = <T>(run: () => T): T => db.transaction(run).immediate();

  const fact = (name: string) =>
    db
      .query<Fact, [string]>("select at, message from facts where name = ?")
      .get(name);

  const saveFact = (name: string, at: Date, message: string | null) =>
    db
      .query(
        `insert into facts (name, at, message) values (?, ?, ?)
        on conflict (name) do update set at = excluded.at, message = excluded.message`,
      )
      .run(name, at.getTime(), message);

  const countReports = (refused: 0 | 1) =>
    db
      .query<{ total: number }, [number]>(
        "select count(*) as total from reports where refused = ?",
      )
      .get(refused)?.total ?? 0;

  const saveWarning = (warning: UsageWarning, arrivedAt: number) => {
    const week = db
      .query<{ ends_at: number }, [string, number]>(
        "select ends_at from week_ends where quota_group = ? and ends_at > ?",
      )
      .get(warning.group, arrivedAt);
    db.query(
      "insert into warnings (quota_group, body, arrived_at, expires_at) values (?, ?, ?, ?)",
    ).run(
      warning.group,
      JSON.stringify(warning),
      arrivedAt,
      week?.ends_at ?? arrivedAt + WEEK_MS,
    );
  };

  return {
    /** Runs synchronous work, with any of the store's methods, as one immediate transaction. */
    transaction,

    /** Keeps the first time it was given: later installations don't change it. */
    saveInstallation(now: Date): void {
      db.query(
        "insert into facts (name, at) values ('installed', ?) on conflict do nothing",
      ).run(now.getTime());
    },

    installedAt(): Date | null {
      const installed = fact("installed");
      return installed && new Date(installed.at);
    },

    cursor(transcript: string): Cursor | null {
      const row = db
        .query<
          {
            size: number;
            last_created_at: string | null;
            last_step_index: number | null;
          },
          [string]
        >(
          "select size, last_created_at, last_step_index from cursors where transcript = ?",
        )
        .get(transcript);
      if (!row) return null;
      const { size, last_created_at, last_step_index } = row;
      return {
        size,
        last:
          last_created_at === null || last_step_index === null
            ? null
            : { created_at: last_created_at, step_index: last_step_index },
      };
    },

    moveCursor(transcript: string, { size, last }: Cursor): void {
      db.query(
        `insert or replace into cursors (transcript, size, last_created_at, last_step_index)
        values (?, ?, ?, ?)`,
      ).run(
        transcript,
        size,
        last?.created_at ?? null,
        last?.step_index ?? null,
      );
    },

    queueReport(report: Report): void {
      db.query("insert into reports (report_id, body) values (?, ?)").run(
        report.report_id,
        JSON.stringify(report),
      );
    },

    /** The reports to send, oldest first, without the refused ones. */
    waitingReports(): Report[] {
      return db
        .query<{ body: string }, []>(
          "select body from reports where refused = 0 order by position",
        )
        .all()
        .map(({ body }): Report => JSON.parse(body));
    },

    /** Deletes the report and saves its warnings, unless another process already did. */
    markSent(reportId: string, warnings: UsageWarning[], now: Date): void {
      transaction(() => {
        saveFact("success", now, null);
        const { changes } = db
          .query("delete from reports where report_id = ?")
          .run(reportId);
        if (changes === 0) return;
        for (const warning of warnings) saveWarning(warning, now.getTime());
      });
    },

    /** Keeps the warnings that came with a check of the connection, since the database gives each only once, and clears the last error, which the check proves is over. */
    saveCheck(warnings: UsageWarning[], now: Date): void {
      transaction(() => {
        db.run("delete from facts where name = 'error'");
        for (const warning of warnings) saveWarning(warning, now.getTime());
      });
    },

    /** Sets the report aside, so it isn't sent again, and saves why as the last error. */
    markRefused(reportId: string, message: string, now: Date): void {
      transaction(() => {
        db.query("update reports set refused = 1 where report_id = ?").run(
          reportId,
        );
        saveFact("error", now, message);
      });
    },

    recordError(message: string, now: Date): void {
      saveFact("error", now, message);
    },

    /** Saves when each group's week ends, from the weekly limits that say it, and drops the warnings of earlier weeks. */
    saveWeekEnds(limits: QuotaLimit[]): void {
      transaction(() => {
        for (const { group, window, resets_at } of limits) {
          const endsAt = Date.parse(resets_at ?? "");
          if (window !== "weekly" || Number.isNaN(endsAt)) continue;
          db.query(
            "insert or replace into week_ends (quota_group, ends_at) values (?, ?)",
          ).run(group, endsAt);
          db.query(
            "delete from warnings where quota_group = ? and arrived_at <= ?",
          ).run(group, endsAt - WEEK_MS);
          db.query(
            `update warnings set expires_at = min(expires_at, ?1)
            where quota_group = ?2 and arrived_at < ?1`,
          ).run(endsAt, group);
        }
      });
    },

    /** Whether any warning waits, expired ones included. It only reads. */
    hasWarnings(): boolean {
      return db.query("select 1 from warnings limit 1").get() !== null;
    },

    /** Takes every warning out and returns the ones whose week hasn't ended, oldest first. */
    takeWarnings(now: Date): UsageWarning[] {
      return transaction(() => {
        const rows = db
          .query<{ body: string }, [number]>(
            "select body from warnings where expires_at > ? order by position",
          )
          .all(now.getTime());
        db.run("delete from warnings");
        return rows.map(({ body }): UsageWarning => JSON.parse(body));
      });
    },

    status(): Status {
      const success = fact("success");
      const error = fact("error");
      return {
        waiting: countReports(0),
        refused: countReports(1),
        lastSuccess: success && new Date(success.at),
        lastError: error && {
          at: new Date(error.at),
          message: error.message ?? "",
        },
      };
    },

    close(): void {
      db.close(true);
    },
  };
}

function prepareSchema(db: Database): void {
  const isReady = () =>
    (db.query<{ user_version: number }, []>("pragma user_version").get()
      ?.user_version ?? 0) >= SCHEMA_VERSION;
  if (isReady()) return;
  db.transaction(() => {
    if (isReady()) return;
    db.run(SCHEMA);
    db.run(`pragma user_version = ${SCHEMA_VERSION}`);
  }).immediate();
}
