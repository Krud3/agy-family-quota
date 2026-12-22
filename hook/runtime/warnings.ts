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

export function warningsOutput(warnings: UsageWarning[]) {
  if (warnings.length === 0) return {};
  const userMessage = `agy-family-quota: ${warnings.map(warningText).join(" ")}`;
  return { injectSteps: [{ errorMessage: { userMessage } }] };
}
