import type { QuotaGroup, UsageWarning } from "./store.ts";

const GROUP_NAMES: Record<QuotaGroup, string> = {
  gemini: "Gemini",
  claude_gpt: "Claude and GPT",
};

const percentage = (value: number) => `${Math.floor(value * 100 + 1e-6)}%`;

function warningText(warning: UsageWarning): string {
  const group = GROUP_NAMES[warning.group];
  switch (warning.kind) {
    case "share_80":
      return `you have passed 80% of your ${group} share this week: ${percentage(warning.used)} used of your ${percentage(warning.share)}.`;
    case "share_100":
      return `you have used up your ${group} share this week: ${percentage(warning.used)} used of your ${percentage(warning.share)}.`;
    case "family_15":
      return `the family has ${percentage(warning.remaining)} of this week's ${group} quota left.`;
  }
}

const capitalize = (text: string) => text[0]?.toUpperCase() + text.slice(1);

export function warningsOutput(warnings: UsageWarning[]) {
  if (warnings.length === 0) return {};
  const texts = warnings.map(warningText);
  const sentences = [texts[0], ...texts.slice(1).map(capitalize)];
  const userMessage = `agy-family-quota: ${sentences.join(" ")}`;
  return { injectSteps: [{ errorMessage: { userMessage } }] };
}
