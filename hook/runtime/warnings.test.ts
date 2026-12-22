import { describe, expect, test } from "bun:test";
import type { UsageWarning } from "./store.ts";
import { warningsOutput } from "./warnings.ts";

const shown = (userMessage: string) => ({
  injectSteps: [{ errorMessage: { userMessage } }],
});

const nearShare = (used: number): UsageWarning => ({
  group: "gemini",
  kind: "share_80",
  used,
  share: 0.25,
});

describe("warningsOutput", () => {
  test("Near the share", () => {
    expect(warningsOutput([nearShare(0.214)])).toEqual(
      shown(
        "agy-family-quota: you have passed 80% of your Gemini share this week: 21% used of your 25%.",
      ),
    );
  });

  test("Share used up", () => {
    expect(
      warningsOutput([
        { group: "claude_gpt", kind: "share_100", used: 0.26, share: 0.25 },
      ]),
    ).toEqual(
      shown(
        "agy-family-quota: you have used up your Claude and GPT share this week: 26% used of your 25%.",
      ),
    );
  });

  test("The family is running out", () => {
    expect(
      warningsOutput([
        { group: "gemini", kind: "family_15", remaining: 0.149 },
      ]),
    ).toEqual(
      shown(
        "agy-family-quota: the family has 14% of this week's Gemini quota left.",
      ),
    );
  });

  test("Several warnings", () => {
    expect(
      warningsOutput([
        nearShare(0.214),
        { group: "gemini", kind: "family_15", remaining: 0.149 },
      ]),
    ).toEqual(
      shown(
        "agy-family-quota: you have passed 80% of your Gemini share this week: 21% used of your 25%. The family has 14% of this week's Gemini quota left.",
      ),
    );
  });

  test("shows nothing when no warning waits", () => {
    expect(warningsOutput([])).toEqual({});
  });

  test.each([
    [0.29, "29%"],
    [0.57, "57%"],
  ])("does not round %p down to the percent below", (used, percentage) => {
    expect(warningsOutput([nearShare(used)])).toEqual(
      shown(
        `agy-family-quota: you have passed 80% of your Gemini share this week: ${percentage} used of your 25%.`,
      ),
    );
  });
});
