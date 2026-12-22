import { createContext, use } from "react";
import type { Load } from "@/shared/loading";
import type { CurrentGifts, GiftRequest } from "../api/gifts";
import type { GiftError } from "./gift-error";

/**
 * The actions never reject: they give the reason they failed, or null. They resolve once the gifts
 * were loaded again, failed or not.
 */
export type GiftActions = {
  ask: (request: GiftRequest) => Promise<GiftError | null>;
  answer: (giftId: string, accept: boolean) => Promise<GiftError | null>;
  cancel: (giftId: string) => Promise<GiftError | null>;
};

export type Gifts = Load<CurrentGifts> & GiftActions;

export const GiftsContext = createContext<{
  gifts: Gifts;
  memberId: string;
} | null>(null);

function useProvided() {
  const provided = use(GiftsContext);
  if (!provided) throw new Error("Only what is inside GiftsProvider has gifts");
  return provided;
}

export function useGifts(): Gifts {
  return useProvided().gifts;
}

/** How many requests wait for the member's answer: none until they are loaded. */
export function useRequestsToAnswer(): number {
  const { gifts, memberId } = useProvided();
  if (gifts.status !== "ready") return 0;
  return gifts.data.gifts.filter(
    ({ status, giver }) => status === "pending" && giver.id === memberId,
  ).length;
}
