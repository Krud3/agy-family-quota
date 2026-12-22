import { supabase, unwrap } from "@/shared/api";

export type GiftGroup = "gemini" | "claude_gpt";

type GiftStatus = "pending" | "accepted" | "declined" | "canceled";

type Person = { id: string; name: string };

export type Gift = {
  id: string;
  group: GiftGroup;
  giver: Person;
  requester: Person;
  points: number;
  status: GiftStatus;
};

export type GiftsWeek = {
  groups: {
    group: GiftGroup;
    weekId: string | null;
    shares: { memberId: string; used: number; share: number }[];
  }[];
};

export type CurrentGifts = {
  groups: GiftsWeek["groups"];
  /** The whole family's, of the groups' current weeks, the newest first. */
  gifts: Gift[];
};

export async function loadGifts(
  loadWeek: () => Promise<GiftsWeek>,
): Promise<CurrentGifts> {
  const { groups } = await loadWeek();
  const groupOf = new Map<string, GiftGroup>();
  for (const { group, weekId } of groups) {
    if (weekId) groupOf.set(weekId, group);
  }
  if (groupOf.size === 0) return { groups, gifts: [] };

  const [rows, members] = await Promise.all([
    unwrap(
      supabase
        .from("gifts")
        .select("id, week_id, giver_id, requester_id, points, status")
        .in("week_id", [...groupOf.keys()])
        .order("created_at", { ascending: false })
        .overrideTypes<{ status: GiftStatus }[]>(),
    ),
    // Those who left the family too: their gifts of the week are still listed.
    unwrap(supabase.from("members").select("id, name")),
  ]);

  const person = (id: string): Person => ({
    id,
    name: members.find((member) => member.id === id)?.name ?? "?",
  });
  const gifts = rows.flatMap(
    ({ week_id, giver_id, requester_id, ...gift }): Gift[] => {
      const group = groupOf.get(week_id);
      return group
        ? [
            {
              ...gift,
              group,
              giver: person(giver_id),
              requester: person(requester_id),
            },
          ]
        : [];
    },
  );
  return { groups, gifts };
}

export type GiftRequest = { giverId: string; group: GiftGroup; points: number };

export const requestGift = ({ giverId, group, points }: GiftRequest) =>
  unwrap(
    supabase.rpc("request_gift", {
      giver_id: giverId,
      quota_group: group,
      points,
    }),
  );

export const answerGift = (giftId: string, accept: boolean) =>
  unwrap(supabase.rpc("answer_gift", { gift_id: giftId, accept }));

export const cancelGift = (giftId: string) =>
  unwrap(supabase.rpc("cancel_gift", { gift_id: giftId }));
