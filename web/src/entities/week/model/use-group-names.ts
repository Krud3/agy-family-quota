import { useTexts } from "@/shared/i18n";
import { texts } from "../config/texts";
import type { QuotaGroup } from "./groups";

export function useGroupNames(): Record<QuotaGroup, string> {
  return useTexts(texts);
}
