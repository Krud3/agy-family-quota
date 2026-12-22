import { QUOTA_GROUPS, type QuotaGroup } from "@/entities/week";
import { supabase, unwrap } from "@/shared/api";

export type Verdict = "move_up" | "stay" | "move_down" | "not_enough_data";

export type GroupWeeks = {
  group: QuotaGroup;
  ended: number;
  ranOut: number;
};

export type MonthMember = {
  id: string;
  name: string;
  /** Fraction of the family's cost in the month. */
  costShare: number;
  pointsGiven: number;
  pointsReceived: number;
};

export type Month = {
  /** Its first day, as `YYYY-MM-DD`. */
  month: string;
  verdict: Verdict;
  /** From the one who used the most to the one who used the least. */
  members: MonthMember[];
  /** Every group, in the order they're shown. */
  weeks: GroupWeeks[];
};

/** The months with data, oldest first. */
export async function loadMonths(): Promise<Month[]> {
  const [verdicts, weeks, members] = await Promise.all([
    unwrap(
      supabase
        .from("month_verdicts")
        .select("month, verdict")
        .order("month")
        .overrideTypes<{ month: string; verdict: Verdict }[]>(),
    ),
    unwrap(
      supabase
        .from("month_weeks")
        .select("month, quota_group, weeks, weeks_at_limit")
        .overrideTypes<{ month: string }[]>(),
    ),
    unwrap(
      supabase
        .from("month_members")
        .select(
          "month, member_id, name, cost_share, points_given, points_received",
        )
        .order("cost_share", { ascending: false })
        .order("name")
        .overrideTypes<{ month: string }[]>(),
    ),
  ]);

  return verdicts.map(({ month, verdict }) => ({
    month,
    verdict,
    members: members
      .filter((row) => row.month === month)
      .map((row) => ({
        id: row.member_id,
        name: row.name,
        costShare: row.cost_share,
        pointsGiven: row.points_given,
        pointsReceived: row.points_received,
      })),
    weeks: QUOTA_GROUPS.map((group) => {
      const found = weeks.find(
        (row) => row.month === month && row.quota_group === group,
      );
      return {
        group,
        ended: found?.weeks ?? 0,
        ranOut: found?.weeks_at_limit ?? 0,
      };
    }),
  }));
}
