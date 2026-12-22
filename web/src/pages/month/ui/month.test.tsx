import {
  afterEach,
  beforeEach,
  describe,
  expect,
  setSystemTime,
  test,
} from "bun:test";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemberGate } from "@/entities/member";
import { MonthPage } from "@/pages/month";
import type { Tables } from "@/shared/api";
import { LanguageProvider } from "@/shared/i18n";
import { LookProvider } from "@/shared/theme";
import { fakeBackend } from "../../../../tests/backend";

const backend = fakeBackend();

const NOVEMBER = "2026-11-01";
const DECEMBER = "2026-12-01";

function member(
  month: string,
  name: string,
  cost_share: number,
  points_given = 0,
  points_received = 0,
): Tables<"month_members"> {
  return {
    month,
    member_id: name.toLowerCase(),
    name,
    cost_share,
    points_given,
    points_received,
  };
}

function weeks(
  month: string,
  quota_group: string,
  total: number,
  weeks_at_limit: number,
): Tables<"month_weeks"> {
  return { month, quota_group, weeks: total, weeks_at_limit, peak_used: 0.5 };
}

const MEMBERS = [
  member(DECEMBER, "Diego", 0.19),
  member(DECEMBER, "Ana", 0.29),
  member(DECEMBER, "Carla", 0.08, 5, 0),
  member(DECEMBER, "Bruno", 0.44, 0, 5),
  member(NOVEMBER, "Bruno", 0.38, 0, 12),
  member(NOVEMBER, "Ana", 0.31, 2, 0),
  member(NOVEMBER, "Diego", 0.2),
  member(NOVEMBER, "Carla", 0.11, 10, 0),
];

const WEEKS = [
  weeks(NOVEMBER, "gemini", 4, 2),
  weeks(NOVEMBER, "claude_gpt", 4, 0),
  weeks(DECEMBER, "gemini", 3, 1),
  weeks(DECEMBER, "claude_gpt", 3, 0),
];

const VERDICTS: Tables<"month_verdicts">[] = [
  { month: DECEMBER, verdict: "stay" },
  { month: NOVEMBER, verdict: "move_up" },
];

type Data = {
  members?: Tables<"month_members">[];
  weekRows?: Tables<"month_weeks">[];
  verdicts?: Tables<"month_verdicts">[];
};

function serve({
  members = MEMBERS,
  weekRows = WEEKS,
  verdicts = VERDICTS,
}: Data = {}) {
  backend.rows("month_members", members);
  backend.rows("month_weeks", weekRows);
  backend.rows("month_verdicts", verdicts);
}

function open(data: Data = {}) {
  serve(data);
  render(
    <LanguageProvider>
      <LookProvider>
        <MemberGate
          signedOut={() => null}
          outside={() => null}
          waiting={(content) => content}
        >
          <MonthPage />
        </MemberGate>
      </LookProvider>
    </LanguageProvider>,
  );
  return userEvent.setup();
}

const only = (verdict: string, ...weekRows: Tables<"month_weeks">[]) => ({
  verdicts: [{ month: DECEMBER, verdict }],
  weekRows,
});

const said = (element: HTMLElement) =>
  (element.textContent ?? "").replace(/\s+/g, " ");

const title = async () =>
  said(await screen.findByRole("heading", { level: 1 }));
const region = (name: string) => screen.findByRole("region", { name });
const button = (name: string) =>
  screen.findByRole<HTMLButtonElement>("button", { name });
const items = async (of: string) =>
  within(await region(of)).getAllByRole("listitem");
const tableRows = async () =>
  within(await region("Points gifted"))
    .getAllByRole("row")
    .map((row) => [...row.children].map((cell) => cell.textContent));

beforeEach(() => {
  setSystemTime(new Date("2026-12-22T15:00:00Z"));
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

afterEach(() => {
  setSystemTime();
});

describe("Choosing the month", () => {
  test("The month under way", async () => {
    setSystemTime(new Date("2027-01-01T03:00:00Z"));
    open();
    expect(await title()).toBe("December so far");
  });

  test("A finished month", async () => {
    const user = open();
    await user.click(await button("Previous"));
    expect(await title()).toBe("November 2026");
  });

  test("The first and the last month", async () => {
    const user = open();
    expect((await button("Next")).disabled).toBe(true);
    expect((await button("Previous")).disabled).toBe(false);
    await user.click(await button("Previous"));
    expect((await button("Previous")).disabled).toBe(true);
    expect((await button("Next")).disabled).toBe(false);
  });

  test("No month yet", async () => {
    open({ members: [], weekRows: [], verdicts: [] });
    expect(
      await screen.findByText("Nobody has used the quota yet."),
    ).toBeDefined();
    expect(screen.queryByRole("button", { name: "Previous" })).toBeNull();
  });

  test("keeps the month being read when a refresh brings a newer one", async () => {
    open({ verdicts: [{ month: NOVEMBER, verdict: "move_up" }] });
    expect(await title()).toBe("November 2026");
    serve();
    await act(async () => {
      document.dispatchEvent(new Event("visibilitychange"));
    });
    await waitFor(async () => {
      expect((await button("Next")).disabled).toBe(false);
    });
    expect(await title()).toBe("November 2026");
  });
});

describe("The verdict and its reason", () => {
  test("Move up", async () => {
    open(
      only(
        "move_up",
        weeks(DECEMBER, "claude_gpt", 4, 0),
        weeks(DECEMBER, "gemini", 4, 2),
      ),
    );
    expect(said(await region("A bigger plan would fit you better"))).toContain(
      "Gemini ran out in 2 of the 4 weeks that ended this month.",
    );
  });

  test("Stay", async () => {
    open();
    expect(said(await region("The plan is the right size"))).toContain(
      "Gemini ran out in 1 of the 3 weeks that have ended. With 2, a bigger one would make sense.",
    );
  });

  test("says so when a plan that stays never ran out", async () => {
    open(only("stay", weeks(DECEMBER, "gemini", 3, 0)));
    expect(said(await region("The plan is the right size"))).toContain(
      "No group ran out in the weeks that have ended.",
    );
  });

  test("Move down", async () => {
    open(only("move_down", weeks(DECEMBER, "gemini", 2, 0)));
    expect(said(await region("A smaller plan would be enough"))).toContain(
      "No week used more than 20% of either group.",
    );
  });

  test("Too early", async () => {
    open(only("not_enough_data", weeks(DECEMBER, "gemini", 1, 1)));
    expect(said(await region("It’s too early to tell"))).toContain(
      "It takes two finished weeks of a group.",
    );
  });
});

describe("Who used, gave and received", () => {
  test("The ranking", async () => {
    open();
    const rows = (await items("Who used the quota")).map(said);
    expect(rows).toEqual([
      "Brunoused the most44%",
      "Ana (you)29%",
      "Diego19%",
      "Carlaused the least8%",
    ]);
    expect(
      within(await region("Who used the quota")).getByRole("img", {
        name: "Bruno: 44%",
      }),
    ).toBeDefined();
  });

  test("Nobody stands out", async () => {
    const user = open({
      members: [
        member(NOVEMBER, "Ana", 1),
        member(DECEMBER, "Ana", 0.5),
        member(DECEMBER, "Bruno", 0.5),
      ],
    });
    expect((await items("Who used the quota")).map(said)).toEqual([
      "Ana (you)50%",
      "Bruno50%",
    ]);
    await user.click(await button("Previous"));
    expect((await items("Who used the quota")).map(said)).toEqual([
      "Ana (you)100%",
    ]);
  });

  test("Points gifted", async () => {
    open();
    expect(await tableRows()).toEqual([
      ["Member", "Gave", "Received"],
      ["Bruno", "0", "5"],
      ["Ana (you)", "0", "0"],
      ["Diego", "0", "0"],
      ["Carla", "5", "0"],
    ]);
  });
});

describe("Weeks that ran out", () => {
  test("One of three", async () => {
    open();
    expect((await items("Weeks that ran out")).map(said)).toEqual([
      "Gemini1 of 3",
      "Claude and GPT0 of 3",
    ]);
  });

  test("No finished week", async () => {
    open(only("not_enough_data", weeks(DECEMBER, "gemini", 1, 0)));
    expect((await items("Weeks that ran out")).map(said)).toEqual([
      "Gemini0 of 1",
      "Claude and GPT0 of 0",
    ]);
  });
});

test("says it all in Spanish", async () => {
  localStorage.setItem("language", "es");
  const user = open();
  expect(await title()).toBe("Diciembre hasta hoy");
  expect(said(await region("El plan es del tamaño correcto"))).toContain(
    "Gemini se agotó en 1 de las 3 semanas que han terminado. Con 2 convendría uno más grande.",
  );
  expect((await items("Quién usó la cuota")).map(said)[0]).toBe(
    "Brunoquien más usó44%",
  );
  expect((await items("Semanas en que se agotó")).map(said)[1]).toBe(
    "Claude y GPT0 de 3",
  );
  await user.click(await button("Anterior"));
  expect(await title()).toBe("Noviembre de 2026");
  expect(said(await region("Les conviene un plan más grande"))).toContain(
    "Gemini se agotó en 2 de las 4 semanas que terminaron este mes.",
  );
});
