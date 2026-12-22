import { supabase, unwrap } from "@/shared/api";
import { QUOTA_GROUPS, type QuotaGroup } from "../model/groups";

export type MemberShare = {
  memberId: string;
  name: string;
  /** Fractions of the group's weekly limit, as are `share`, `given` and `received`. */
  used: number;
  share: number;
  given: number;
  received: number;
  state: "ok" | "near" | "reached";
};

export type Limit = { remaining: number; resetsAt: string | null };

export type GroupWeek = {
  group: QuotaGroup;
  /** Null when the group has no current week, and then `shares` is empty. */
  weekId: string | null;
  /** By name. */
  shares: MemberShare[];
  /** A limit is null when it was never read. */
  weekly: Limit | null;
  fiveHour: Limit | null;
};

export type Week = {
  /** Every group, in the order they're shown. */
  groups: GroupWeek[];
  /** The newest reading of any limit. */
  readAt: string | null;
};

export async function loadWeek(): Promise<Week> {
  const [shares, limits] = await Promise.all([
    unwrap(
      supabase
        .from("week_shares")
        .select(
          "quota_group, week_id, member_id, name, used, share, given, received, state",
        )
        .order("name")
        .overrideTypes<
          {
            share: number;
            given: number;
            received: number;
            state: MemberShare["state"];
          }[]
        >(),
    ),
    unwrap(
      supabase
        .from("quota_status")
        .select("quota_group, quota_window, remaining, resets_at, read_at")
        .overrideTypes<{ remaining: number }[]>(),
    ),
  ]);

  const groups = QUOTA_GROUPS.map((group): GroupWeek => {
    const rows = shares.filter((row) => row.quota_group === group);
    const limit = (window: "weekly" | "5h"): Limit | null => {
      const found = limits.find(
        (row) => row.quota_group === group && row.quota_window === window,
      );
      return found
        ? { remaining: found.remaining, resetsAt: found.resets_at }
        : null;
    };
    return {
      group,
      weekId: rows[0]?.week_id ?? null,
      shares: rows.map(
        ({ quota_group, week_id, member_id, ...figures }): MemberShare => ({
          memberId: member_id,
          ...figures,
        }),
      ),
      weekly: limit("weekly"),
      fiveHour: limit("5h"),
    };
  });
  const [readAt] = limits
    .map((row) => row.read_at)
    .sort((one, other) => Date.parse(other) - Date.parse(one));

  return { groups, readAt: readAt ?? null };
}
