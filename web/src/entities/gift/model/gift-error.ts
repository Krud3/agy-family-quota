import { Refused } from "@/shared/api";
import { useTexts } from "@/shared/i18n";
import { refusals } from "../config/refusals";
import { texts } from "../config/texts";

type Refusal = keyof typeof refusals.en;

/** Why an action failed: what the database said, or `not-sent` for any reason with no text. */
export type GiftError = Refusal | "not-sent";

const isKnown = (message: string): message is Refusal =>
  Object.hasOwn(refusals.en, message);

export function giftErrorOf(error: unknown): GiftError {
  return error instanceof Refused && isKnown(error.message)
    ? error.message
    : "not-sent";
}

/** Gives an error's text. `name` is the other member of the request. */
export function useGiftErrorText(): (error: GiftError, name: string) => string {
  const reasons = useTexts(refusals);
  const { notSent } = useTexts(texts);
  return (error, name) =>
    error === "not-sent"
      ? notSent
      : reasons[error].replace("{name}", () => name);
}
