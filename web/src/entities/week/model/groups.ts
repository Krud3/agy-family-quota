export const QUOTA_GROUPS = ["gemini", "claude_gpt"] as const;

export type QuotaGroup = (typeof QUOTA_GROUPS)[number];
