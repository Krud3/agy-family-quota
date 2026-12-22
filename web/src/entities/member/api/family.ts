import { supabase, unwrap } from "@/shared/api";
import type { Reader } from "../model/member";

function kept<T>(previous: T | undefined, latest: T): T {
  return JSON.stringify(previous) === JSON.stringify(latest) && previous
    ? previous
    : latest;
}

/**
 * Loads the account's member and family, or null when it belongs to no active member. Each load
 * gives the previous objects themselves when their id and name are the same.
 */
export function familyLoader(accountId: string): () => Promise<Reader | null> {
  let latest: Reader | null = null;
  return async () => {
    const rows = await unwrap(
      supabase
        .from("members")
        .select("id, name, user_id")
        .eq("active", true)
        .order("name"),
    );
    const own = rows.find((row) => row.user_id === accountId);
    latest = own
      ? {
          member: kept(latest?.member, { id: own.id, name: own.name }),
          family: kept(
            latest?.family,
            rows.map(({ id, name }) => ({ id, name })),
          ),
        }
      : null;
    return latest;
  };
}
