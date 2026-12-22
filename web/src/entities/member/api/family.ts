import { supabase, unwrap } from "@/shared/api";

export type FamilyRow = { id: string; name: string; user_id: string | null };

/** Each load gives the previous rows themselves when nothing changed in them. */
export function familyLoader(): () => Promise<FamilyRow[]> {
  let latest: FamilyRow[] = [];
  return async () => {
    const rows = await unwrap(
      supabase
        .from("members")
        .select("id, name, user_id")
        .eq("active", true)
        .order("name"),
    );
    if (JSON.stringify(rows) !== JSON.stringify(latest)) latest = rows;
    return latest;
  };
}
