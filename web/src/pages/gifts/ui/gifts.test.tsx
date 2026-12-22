import { beforeEach, describe, expect, test } from "bun:test";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { GiftsProvider } from "@/entities/gift";
import { MemberGate, useMember } from "@/entities/member";
import { loadWeek } from "@/entities/week";
import { GiftsPage } from "@/pages/gifts";
import type { Tables } from "@/shared/api";
import { LanguageProvider, LanguageSwitch } from "@/shared/i18n";
import { fakeBackend } from "../../../../tests/backend";

const backend = fakeBackend();

let gifts: Tables<"gifts">[];
let shares: Tables<"week_shares">[];

function share(
  name: string,
  used: number,
  quota_group = "gemini",
): Tables<"week_shares"> {
  return {
    quota_group,
    week_id: `week-of-${quota_group}`,
    ends_at: "2026-12-29T04:17:00Z",
    member_id: name.toLowerCase(),
    name,
    used,
    share: 0.25,
    given: 0,
    received: 0,
    state: "ok",
  };
}

const gift = (
  id: string,
  requester_id: string,
  giver_id: string,
  over: Partial<Tables<"gifts">> = {},
): Tables<"gifts"> => ({
  id,
  requester_id,
  giver_id,
  week_id: "week-of-gemini",
  points: 5,
  status: "pending",
  created_at: "2026-12-22T10:00:00Z",
  answered_at: null,
  ...over,
});

const member = (name: string, active = true): Tables<"members"> => ({
  id: name.toLowerCase(),
  name,
  email: `${name.toLowerCase()}@example.com`,
  user_id: `user-${name.toLowerCase()}`,
  active,
});

function close(id: string, status: string) {
  const found = gifts.find((row) => row.id === id);
  if (!found) throw new Error(`There is no gift ${id}`);
  found.status = status;
  return found;
}

beforeEach(() => {
  localStorage.setItem("language", "en");
  gifts = [];
  shares = [
    share("Ana", 0.1),
    share("Bruno", 0.31),
    share("Ana", 0.04, "claude_gpt"),
  ];
  backend.signIn({ id: "user-ana", email: "ana@example.com" });
  backend.rows("members", [
    member("Ana"),
    member("Bruno"),
    member("Carla"),
    member("Diego"),
    member("Elena", false),
  ]);
  backend.rows("quota_status", []);
  backend.answer("answer_gift", ({ gift_id, accept }) => {
    const { points, giver_id, week_id } = close(
      gift_id,
      accept ? "accepted" : "declined",
    );
    const giver = shares.find(
      (row) => row.member_id === giver_id && row.week_id === week_id,
    );
    if (accept && giver?.share) giver.share -= points / 100;
    return undefined;
  });
  backend.answer("cancel_gift", ({ gift_id }) => {
    close(gift_id, "canceled");
    return undefined;
  });
  backend.answer("request_gift", ({ giver_id, quota_group, points }) => {
    gifts.push(
      gift("asked", "ana", giver_id, {
        points,
        week_id: `week-of-${quota_group}`,
      }),
    );
    return "asked";
  });
});

function Shell() {
  return (
    <GiftsProvider memberId={useMember().id} loadWeek={loadWeek}>
      <LanguageSwitch />
      <GiftsPage />
    </GiftsProvider>
  );
}

async function open() {
  backend.rows("gifts", gifts);
  backend.rows("week_shares", shares);
  render(
    <LanguageProvider>
      <MemberGate
        signedOut={() => null}
        outside={() => null}
        waiting={(content) => content}
      >
        <Shell />
      </MemberGate>
    </LanguageProvider>,
  );
  await screen.findByRole("heading", { level: 1 });
}

const said = (element: HTMLElement) =>
  (element.textContent ?? "").replace(/\s+/g, " ");
const listed = (name: string) => {
  const list = screen.queryByRole("list", { name });
  return list ? within(list).getAllByRole("listitem") : [];
};
const waiting = () => listed("Waiting for an answer");
const closed = () => listed("Closed this week");
const button = (name: string) =>
  screen.getByRole<HTMLButtonElement>("button", { name });
const press = (name: string) => userEvent.click(button(name));
const points = () =>
  screen.getByRole<HTMLInputElement>("spinbutton", {
    name: "Points, from 1 to 25",
  });
const choose = (field: string, option: string) =>
  userEvent.selectOptions(
    screen.getByRole("combobox", { name: field }),
    option,
  );

describe("Requests waiting for an answer", () => {
  test("A request for the member", async () => {
    gifts = [gift("1", "diego", "ana", { week_id: "week-of-claude_gpt" })];
    await open();
    const [row, ...others] = waiting();
    expect(others).toEqual([]);
    expect(said(row as HTMLElement)).toContain(
      "Diego asks you for 5 points of Claude and GPT",
    );
    expect(said(row as HTMLElement)).toContain(
      "You have 21 points left unused",
    );
    expect(button("Decline")).toBeDefined();
    expect(button("Give 5 points")).toBeDefined();
    expect(screen.queryByRole("button", { name: "Cancel" })).toBeNull();
  });

  test("says a single point as one", async () => {
    gifts = [gift("1", "diego", "ana", { points: 1 })];
    shares = [share("Ana", 0.24)];
    await open();
    expect(waiting().map(said)).toEqual([
      "Diego asks you for 1 point of GeminiYou have 1 point left unusedDeclineGive 1 point",
    ]);
  });

  test("A request the member made", async () => {
    gifts = [gift("1", "ana", "diego", { points: 4 })];
    await open();
    expect(waiting().map(said)).toEqual([
      "You asked Diego for 4 points of GeminiNo answer yetCancel",
    ]);
  });

  test("A request between others", async () => {
    gifts = [gift("1", "bruno", "diego")];
    await open();
    expect(waiting()).toEqual([]);
    expect(closed()).toEqual([]);
    expect(screen.getByText("No requests are waiting.")).toBeDefined();
  });

  test("Nothing is waiting", async () => {
    shares = [];
    await open();
    expect(screen.getByText("No requests are waiting.")).toBeDefined();
  });
});

describe("Answering from the page", () => {
  test("Giving", async () => {
    gifts = [
      gift("1", "bruno", "ana"),
      gift("2", "carla", "ana", { points: 3 }),
    ];
    await open();
    expect(screen.getAllByText("You have 15 points left unused")).toHaveLength(
      2,
    );
    await press("Give 5 points");
    await waitFor(() =>
      expect(closed().map(said)).toEqual([
        "Ana to Bruno: 5 points of GeminiAccepted",
      ]),
    );
    expect(waiting()).toHaveLength(1);
    expect(screen.getByText("You have 10 points left unused")).toBeDefined();
    expect(backend.requestsTo("answer_gift").map(({ body }) => body)).toEqual([
      { gift_id: "1", accept: true },
    ]);
  });

  test("Declining", async () => {
    gifts = [gift("1", "bruno", "ana")];
    await open();
    await press("Decline");
    await waitFor(() =>
      expect(closed().map(said)).toEqual([
        "Ana to Bruno: 5 points of GeminiDeclined",
      ]),
    );
    expect(waiting()).toEqual([]);
  });

  test("Canceling", async () => {
    gifts = [gift("1", "ana", "bruno")];
    await open();
    await press("Cancel");
    await waitFor(() =>
      expect(closed().map(said)).toEqual([
        "Bruno to Ana: 5 points of GeminiCanceled",
      ]),
    );
    expect(waiting()).toEqual([]);
  });

  test("The answer is refused", async () => {
    gifts = [gift("1", "bruno", "ana"), gift("2", "carla", "ana")];
    await open();
    backend.refuse("answer_gift", "You don't have that many points left");
    shares[0] = share("Ana", 0.22);
    const [first] = waiting();
    await userEvent.click(
      within(first as HTMLElement).getByRole("button", {
        name: "Give 5 points",
      }),
    );
    await waitFor(() =>
      expect(waiting().map((row) => said(row).includes("t have that"))).toEqual(
        [true, false],
      ),
    );
    expect(screen.getByRole("alert").textContent).toBe(
      "You don’t have that many points left.",
    );
    expect(screen.getAllByText("You have 3 points left unused")).toHaveLength(
      2,
    );

    await press("Cambiar a español");
    expect(screen.getByRole("alert").textContent).toBe(
      "No te quedan tantos puntos.",
    );
  });

  test("keeps the reason next to a request that someone closed first", async () => {
    gifts = [gift("1", "bruno", "ana")];
    await open();
    backend.refuse("answer_gift", "This request is already closed");
    close("1", "canceled");
    await press("Give 5 points");
    await waitFor(() =>
      expect(closed().map(said)).toEqual([
        "Ana to Bruno: 5 points of GeminiCanceledThis request was already closed.",
      ]),
    );
  });

  test("keeps the reason of a request that is no longer listed", async () => {
    gifts = [gift("1", "bruno", "ana")];
    await open();
    backend.refuse("answer_gift", "The week of this request is over");
    shares.length = 0;
    await press("Give 5 points");
    expect(await screen.findByText("No requests are waiting.")).toBeDefined();
    expect(screen.getByRole("alert").textContent).toBe(
      "The week of this request is over.",
    );
    expect(
      screen.getByText("Bruno asks you for 5 points of Gemini"),
    ).toBeDefined();
  });

  test("says that an answer couldn't be sent, and lets the member try again", async () => {
    gifts = [gift("1", "bruno", "ana")];
    await open();
    backend.disconnect("answer_gift");
    await press("Decline");
    expect((await screen.findByRole("alert")).textContent).toBe(
      "It couldn’t be sent. Try again.",
    );
    backend.answer("answer_gift", () => {
      close("1", "declined");
      return undefined;
    });
    await waitFor(() => expect(button("Decline").disabled).toBe(false));
    await press("Decline");
    await waitFor(() => expect(closed()).toHaveLength(1));
    expect(screen.queryByRole("alert")).toBeNull();
  });

  test("doesn't say to try again when the answer did arrive", async () => {
    gifts = [gift("1", "bruno", "ana")];
    await open();
    backend.disconnect("answer_gift");
    close("1", "accepted");
    await press("Give 5 points");
    await waitFor(() =>
      expect(closed().map(said)).toEqual([
        "Ana to Bruno: 5 points of GeminiAccepted",
      ]),
    );
  });

  test("Two quick presses", async () => {
    gifts = [gift("1", "bruno", "ana")];
    await open();
    const release = backend.hold("answer_gift");
    const [give, decline] = [button("Give 5 points"), button("Decline")];
    await userEvent.click(give);
    await userEvent.click(give);
    await userEvent.click(decline);
    await act(async () => release());
    await waitFor(() => expect(closed()).toHaveLength(1));
    expect(backend.requestsTo("answer_gift")).toHaveLength(1);
  });

  test("can't be pressed again until the list is fresh", async () => {
    gifts = [gift("1", "bruno", "ana")];
    await open();
    const release = backend.hold("gifts");
    await press("Give 5 points");
    await waitFor(() => expect(backend.requestsTo("gifts")).toHaveLength(2));
    expect(button("Give 5 points").disabled).toBe(true);
    expect(button("Decline").disabled).toBe(true);
    await act(async () => release());
    await waitFor(() => expect(closed()).toHaveLength(1));
  });
});

describe("Closed this week", () => {
  test("Gifts between others", async () => {
    gifts = [
      gift("1", "carla", "bruno", { status: "accepted" }),
      gift("2", "elena", "diego", {
        status: "declined",
        points: 1,
        week_id: "week-of-claude_gpt",
        created_at: "2026-12-22T09:00:00Z",
      }),
    ];
    await open();
    expect(closed().map(said)).toEqual([
      "Bruno to Carla: 5 points of GeminiAccepted",
      "Diego to Elena: 1 point of Claude and GPTDeclined",
    ]);
  });

  test("Another week's gifts", async () => {
    gifts = [
      gift("1", "carla", "bruno", { status: "accepted", week_id: "last-week" }),
      gift("2", "carla", "ana", { week_id: "last-week" }),
    ];
    await open();
    expect(closed()).toEqual([]);
    expect(waiting()).toEqual([]);
  });
});

describe("Asking for points", () => {
  test("Asking", async () => {
    await open();
    const options = within(screen.getByRole("combobox", { name: "From" }));
    expect(options.getAllByRole("option").map(said)).toEqual([
      "Bruno",
      "Carla",
      "Diego",
    ]);
    await choose("From", "Diego");
    await choose("Out of", "Gemini");
    await userEvent.type(points(), "4");
    await press("Send the request");
    await waitFor(() =>
      expect(waiting().map(said)).toEqual([
        "You asked Diego for 4 points of GeminiNo answer yetCancel",
      ]),
    );
    expect(backend.requestsTo("request_gift").map(({ body }) => body)).toEqual([
      { giver_id: "diego", quota_group: "gemini", points: 4 },
    ]);
  });

  test("Points that aren't valid", async () => {
    await open();
    for (const typed of ["0", "26", "2.5", "", "-3", "1e1"]) {
      await userEvent.clear(points());
      if (typed) await userEvent.type(points(), typed);
      expect(screen.queryByRole("alert")).toBeNull();
      await press("Send the request");
      expect(screen.getByRole("alert").textContent).toBe(
        "Ask for 1 to 25 points.",
      );
      expect(points().getAttribute("aria-invalid")).toBe("true");
      await choose("From", "Diego");
    }
    expect(backend.requestsTo("request_gift")).toEqual([]);
  });

  test("The request is refused", async () => {
    await open();
    backend.refuse(
      "request_gift",
      "You already have a pending request with this member for this week",
    );
    await choose("From", "Carla");
    await choose("Out of", "Claude and GPT");
    await userEvent.type(points(), "7");
    await press("Send the request");
    expect((await screen.findByRole("alert")).textContent).toBe(
      "You already have a request waiting with Carla.",
    );
    expect(points().value).toBe("7");
    const chosen = screen
      .getAllByRole<HTMLSelectElement>("combobox")
      .map(({ value }) => value);
    expect(chosen).toEqual(["carla", "claude_gpt"]);

    await press("Cambiar a español");
    expect(screen.getByRole("alert").textContent).toBe(
      "Ya tienes una solicitud en espera con Carla.",
    );
  });

  test("A reason the page doesn't know", async () => {
    await open();
    await userEvent.type(points(), "7");
    for (const fail of [
      () => backend.refuse("request_gift", "toString"),
      () => backend.disconnect("request_gift"),
    ]) {
      fail();
      await waitFor(() =>
        expect(button("Send the request").disabled).toBe(false),
      );
      await press("Send the request");
      expect((await screen.findByRole("alert")).textContent).toBe(
        "It couldn’t be sent. Try again.",
      );
      expect(points().value).toBe("7");
    }
    expect(backend.requestsTo("request_gift")).toHaveLength(2);
  });

  test("sends one request when Enter is pressed twice", async () => {
    await open();
    const release = backend.hold("request_gift");
    await userEvent.type(points(), "4{Enter}{Enter}");
    await act(async () => release());
    await waitFor(() => expect(waiting()).toHaveLength(1));
    expect(backend.requestsTo("request_gift")).toHaveLength(1);
  });

  test("A family of one", async () => {
    backend.rows("members", [member("Ana"), member("Elena", false)]);
    await open();
    expect(
      screen.getByText("There’s nobody else in the family to ask yet."),
    ).toBeDefined();
    expect(screen.queryByRole("combobox")).toBeNull();
    expect(
      screen.queryByRole("button", { name: "Send the request" }),
    ).toBeNull();
  });
});

test("says it all in Spanish", async () => {
  localStorage.setItem("language", "es");
  gifts = [
    gift("1", "diego", "ana", { week_id: "week-of-claude_gpt" }),
    gift("2", "ana", "bruno", { points: 1 }),
    gift("3", "carla", "bruno", { status: "accepted" }),
  ];
  await open();
  expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Regalos");
  expect(listed("Esperan respuesta").map(said)).toEqual([
    "Diego te pide 5 puntos de Claude y GPTTe quedan 21 puntos sin usarRechazarDar 5 puntos",
    "Le pediste a Bruno 1 punto de GeminiAún no respondeCancelar",
  ]);
  expect(listed("Cerrados esta semana").map(said)).toEqual([
    "Bruno a Carla: 5 puntos de GeminiAceptado",
  ]);
  await press("Enviar la solicitud");
  expect(screen.getByRole("alert").textContent).toBe(
    "Pide entre 1 y 25 puntos.",
  );
});
