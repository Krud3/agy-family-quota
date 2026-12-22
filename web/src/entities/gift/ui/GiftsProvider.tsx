import { type ReactNode, useCallback } from "react";
import { useLoad } from "@/shared/loading";
import {
  answerGift,
  cancelGift,
  type GiftRequest,
  type GiftsWeek,
  loadGifts,
  requestGift,
} from "../api/gifts";
import { giftErrorOf } from "../model/gift-error";
import { GiftsContext } from "../model/gifts";

export type GiftsProviderProps = {
  /** The member who is reading the page. */
  memberId: string;
  /** `loadWeek` of `entities/week`. The gifts load again when it changes. */
  loadWeek: () => Promise<GiftsWeek>;
  children: ReactNode;
};

/** Loads the current weeks' gifts once for everything inside. */
export function GiftsProvider({
  memberId,
  loadWeek,
  children,
}: GiftsProviderProps) {
  const load = useCallback(() => loadGifts(loadWeek), [loadWeek]);
  const loaded = useLoad(load);

  async function act(action: Promise<unknown>) {
    const error = await action.then(() => null, giftErrorOf);
    await loaded.reload();
    return error;
  }

  const gifts = {
    ...loaded,
    ask: (request: GiftRequest) => act(requestGift(request)),
    answer: (giftId: string, accept: boolean) =>
      act(answerGift(giftId, accept)),
    cancel: (giftId: string) => act(cancelGift(giftId)),
  };

  return <GiftsContext value={{ gifts, memberId }}>{children}</GiftsContext>;
}
