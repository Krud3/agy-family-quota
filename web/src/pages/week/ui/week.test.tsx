import { beforeEach, describe, expect, test } from "bun:test";
import { render, screen, within } from "@testing-library/react";
import { MemberGate } from "@/entities/member";
import { WeekPage } from "@/pages/week";
import type { Tables } from "@/shared/api";
import { LanguageProvider } from "@/shared/i18n";
import { fakeBackend } from "../../../../tests/backend";

const backend = fakeBackend();

const ago = (minutes: number) =>
  new Date(Date.now() - minutes * 60_000).toISOString();

function share(
  name: string,
  used: number,
  over: Partial<Tables<"week_shares">> = {},
): Tables<"week_shares"> {
  return {
    quota_group: "gemini",
    week_id: `week-of-${over.quota_group ?? "gemini"}`,
    ends_at: "2026-12-29T04:17:00Z",
    member_id: name.toLowerCase(),
    name,
    used,
    share: 0.25,
    given: 0,
    received: 0,
    state: "ok",
    ...over,
  };
}

function limit(
  quota_group: string,
  quota_window: string,
  remaining: number,
  over: Partial<Tables<"quota_status">> = {},
): Tables<"quota_status"> {
  return {
    quota_group,
    quota_window,
    remaining,
    resets_at: "2026-12-29T04:17:00Z",
    read_at: ago(12),
    ...over,
  };
}

const SHARES = [
  share("Diego", 0.11),
  share("Bruno", 0.31, { state: "reached" }),
  share("Ana", 0.24, { state: "near" }),
  share("Carla", 0.05),
];

const LIMITS = [
  limit("gemini", "weekly", 0.29),
  limit("gemini", "5h", 0.82, { resets_at: "2026-12-22T20:40:00Z" }),
  limit("claude_gpt", "weekly", 0.78),
  limit("claude_gpt", "5h", 1, { resets_at: null }),
];

function open({
  shares = SHARES,
  limits = LIMITS,
}: {
  shares?: Tables<"week_shares">[];
  limits?: Tables<"quota_status">[];
} = {}) {
  backend.rows("week_shares", shares);
  backend.rows("quota_status", limits);
  render(
    <LanguageProvider>
      <MemberGate
        signedOut={() => null}
        outside={() => null}
        waiting={(content) => content}
      >
        <WeekPage />
      </MemberGate>
    </LanguageProvider>,
  );
}

const group = (name: string) => screen.findByRole("region", { name });
const said = (element: HTMLElement) =>
  (element.textContent ?? "").replace(/\s+/g, " ");

async function row(member: string, of = "Gemini") {
  const rows = within(await group(of)).getAllByRole("listitem");
  const found = rows.find((item) => said(item).startsWith(member));
  if (!found) throw new Error(`There is no row of ${member}`);
  return found;
}

const shape = (item: HTMLElement) =>
  item.querySelector("path")?.getAttribute("d");

const widths = (item: HTMLElement) =>
  [...within(item).getByRole("img").children].map((part) => {
    const { width, left } = (part as HTMLElement).style;
    return width || left;
  });

beforeEach(() => {
  localStorage.setItem("language", "en");
  backend.signIn({ id: "user-ana", email: "ana@example.com" });
  backend.rows(
    "members",
    ["Ana", "Bruno", "Carla", "Diego"].map((name) => ({
      id: name.toLowerCase(),
      name,
      email: `${name.toLowerCase()}@example.com`,
      user_id: `user-${name.toLowerCase()}`,
      active: true,
    })),
  );
});

const title = () => screen.findByRole("heading", { level: 1 });

describe("The member's own use comes first", () => {
  test("A week with use", async () => {
    open();
    expect((await title()).textContent).toBe(
      "You’ve used 24% of Gemini, and your share is 25%",
    );
  });

  test("Gemini has no current week", async () => {
    open({
      shares: [share("Ana", 0.04, { quota_group: "claude_gpt" })],
    });
    expect((await title()).textContent).toBe("This week");
  });

  test("When it was read", async () => {
    open({
      limits: [
        limit("gemini", "weekly", 0.29, { read_at: ago(90) }),
        limit("claude_gpt", "weekly", 0.78, { read_at: ago(12) }),
      ],
    });
    expect(
      await screen.findByText("Quota last read 12 minutes ago"),
    ).toBeDefined();
  });
});

describe("Each group shows what is left", () => {
  test("What is left", async () => {
    open();
    const gemini = said(await group("Gemini"));
    expect(gemini).toContain("29% left for everyone");
    expect(gemini).toContain("Resets Monday, December 28 at 11:17 PM");
  });

  test("The 5-hour limit", async () => {
    open();
    expect(said(await group("Gemini"))).toContain(
      "5-hour limit, shared by all: 82% left until 3:40 PM",
    );
  });

  test("A limit with no reset time", async () => {
    open({
      limits: [
        limit("gemini", "weekly", 0.29, { resets_at: null }),
        limit("claude_gpt", "5h", 1, { resets_at: null }),
      ],
    });
    const gemini = said(await group("Gemini"));
    expect(gemini).toContain("29% left for everyone");
    expect(gemini).not.toContain("Resets");
    expect(
      within(await group("Claude and GPT")).getByText(
        "5-hour limit, shared by all: 100% left",
      ),
    ).toBeDefined();
  });

  test("A group nobody has used", async () => {
    open({ shares: SHARES });
    const claude = await group("Claude and GPT");
    expect(said(claude)).toContain("78% left for everyone");
    expect(said(claude)).toContain("Its week starts with the first message.");
    expect(within(claude).queryAllByRole("listitem")).toEqual([]);
  });

  test("Nothing was ever read", async () => {
    open({ limits: [limit("gemini", "weekly", 0.29)] });
    const claude = await group("Claude and GPT");
    expect(said(claude)).toBe(
      "Claude and GPTNo machine has reported this group yet.",
    );
  });
});

describe("Each member against their share", () => {
  test("The reader among the others", async () => {
    open();
    const rows = within(await group("Gemini")).getAllByRole("listitem");
    expect(rows.map((item) => said(item).includes("(you)"))).toEqual([
      true,
      false,
      false,
      false,
    ]);
    expect(said(await row("Ana"))).toStartWith("Ana (you)");
    expect(said(await row("Bruno"))).toContain("31% of 25%");
  });

  test("A member near their share", async () => {
    open({
      shares: [
        share("Ana", 0.21, { state: "near" }),
        share("Bruno", 0.22, { state: "near" }),
      ],
    });
    const own = await row("Ana");
    const other = await row("Bruno");
    expect(said(own)).toContain("Near your share");
    expect(said(other)).toContain("Near their share");
    expect(shape(own)).toBe("M6 0 12 12H0Z");
    expect(shape(other)).toBe("M6 0 12 12H0Z");
  });

  test("A member past their share", async () => {
    open();
    const bruno = await row("Bruno");
    expect(said(bruno)).toContain("Share used up");
    expect(shape(bruno)).toBe("M6 0A6 6 0 1 0 6 12 6 6 0 1 0 6 0Z");
  });

  test("Gifts in the week", async () => {
    open({
      shares: [share("Ana", 0.1, { received: 0.05, given: 0.02, share: 0.28 })],
    });
    const ana = within(await row("Ana"));
    expect(ana.getByText("Received 5 points")).toBeDefined();
    expect(ana.getByText("Gave 2 points")).toBeDefined();
  });

  test("Reading a bar without seeing it", async () => {
    open();
    const gemini = within(await group("Gemini"));
    expect(
      gemini.getByRole("img", { name: "Carla: used 5% of a 25% share" }),
    ).toBeDefined();
    expect(
      gemini.getByRole("img", {
        name: "Bruno: used 31% of a 25% share. Share used up",
      }),
    ).toBeDefined();
  });

  test("Shares larger than the scale", async () => {
    open({
      shares: [
        share("Ana", 0.5, { share: 1 }),
        share("Ana", 0.1, { share: 0.25, quota_group: "claude_gpt" }),
      ],
    });
    expect(widths(await row("Ana"))).toEqual(["100%", "50%", "100%"]);
    expect(widths(await row("Ana", "Claude and GPT"))).toEqual([
      "62.5%",
      "25%",
      "62.5%",
    ]);
  });
});

test("says it all in Spanish", async () => {
  localStorage.setItem("language", "es");
  open();
  expect((await title()).textContent).toBe(
    "Usaste 24% de Gemini, y tu parte es 25%",
  );
  const gemini = said(await group("Gemini"));
  expect(gemini).toContain("29% disponible para todos");
  expect(gemini).toContain(
    "Se reinicia el lunes, 28 de diciembre, 11:17 p. m.",
  );
  expect(gemini).toContain("Cerca de tu parte");
  expect(gemini).toContain("de 25%");
  expect(await group("Claude y GPT")).toBeDefined();
});

test.each([
  ["2026-12-22T18:00:00Z", "hasta la 1:00 p. m."],
  ["2026-12-22T06:05:00Z", "hasta la 1:05 a. m."],
  ["2026-12-22T17:00:00Z", "hasta las 12:00 p. m."],
  ["2026-12-22T15:30:00Z", "hasta las 10:30 a. m."],
])("in Spanish, one o'clock is singular: %s", async (resets_at, until) => {
  localStorage.setItem("language", "es");
  open({ limits: [limit("gemini", "5h", 0.82, { resets_at })] });
  expect(said(await group("Gemini"))).toContain(until);
});
