import { beforeEach, expect, spyOn, test } from "bun:test";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { StrictMode } from "react";
import { App } from "@/app/shell";
import type { Tables } from "@/shared/api";
import { supabase } from "@/shared/api";
import { fakeBackend } from "../../../tests/backend";

const SESSION_KEY = "sb-supabase-auth-token";
const ana = { id: "user-ana", email: "ana@example.com" };
const backend = fakeBackend();

let gifts: Tables<"gifts">[];

const member = (name: string): Tables<"members"> => ({
  id: name.toLowerCase(),
  name,
  email: `${name.toLowerCase()}@example.com`,
  user_id: `user-${name.toLowerCase()}`,
  active: true,
});

const share = (name: string, used: number): Tables<"week_shares"> => ({
  quota_group: "gemini",
  week_id: "week-of-gemini",
  ends_at: "2026-12-29T04:17:00Z",
  member_id: name.toLowerCase(),
  name,
  used,
  share: 0.5,
  given: 0,
  received: 0,
  state: "ok",
});

const gift = (
  id: string,
  requester_id: string,
  giver_id: string,
  status = "pending",
): Tables<"gifts"> => ({
  id,
  requester_id,
  giver_id,
  week_id: "week-of-gemini",
  points: 5,
  status,
  created_at: "2026-12-22T10:00:00Z",
  answered_at: null,
});

beforeEach(() => {
  localStorage.setItem("language", "en");
  gifts = [];
  backend.rows("members", [member("Ana"), member("Bruno"), member("Carla")]);
  backend.rows("week_shares", [share("Ana", 0.1), share("Bruno", 0.31)]);
  backend.rows("quota_status", []);
  backend.rows("month_verdicts", []);
  backend.rows("month_weeks", []);
  backend.rows("month_members", []);
  backend.rows("devices", []);
});

function open(address = "/") {
  history.replaceState(null, "", address);
  backend.rows("gifts", gifts);
  return render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
}

const WEEK = /^You’ve used 10% of Gemini/;
const view = (name: string | RegExp) =>
  screen.findByRole("heading", { level: 1, name });
const button = (name: string) => screen.findByRole("button", { name });
const tabs = () => screen.getByRole("navigation", { name: "Views" });
const tab = (name: string | RegExp) =>
  within(tabs()).getByRole("link", { name });
const currentTabs = () =>
  within(tabs())
    .getAllByRole("link")
    .filter((link) => link.getAttribute("aria-current") === "page")
    .map((link) => link.textContent);
const header = () => within(screen.getByRole("banner"));

function expectNothingOfTheFamily() {
  expect(screen.queryByRole("navigation")).toBeNull();
  expect(screen.queryByRole("img", { name: "Google Antigravity" })).toBeNull();
  expect(screen.queryByRole("button", { name: "Sign out" })).toBeNull();
  expect(document.body.textContent).not.toContain("Ana");
  expect(document.body.textContent).not.toContain("Bruno");
}

test("A visitor who isn't signed in", async () => {
  for (const address of ["/", "/gifts", "/month", "/devices", "/nowhere"]) {
    const { unmount } = open(address);
    expectNothingOfTheFamily();

    expect(await button("Continue with Google")).toBeTruthy();
    expectNothingOfTheFamily();
    unmount();
  }
  expect(backend.requests).toEqual([]);
});

/** The client reads the address once, when the page loads: this loads it again. */
async function arriveAt(address: string) {
  history.replaceState(null, "", address);
  Object.assign(supabase.auth, { initializePromise: null });
  await supabase.auth.initialize();
}

/** The fake backend doesn't exchange a code for a session, so this does it around it. */
function exchangeCodes() {
  const exchanged: unknown[] = [];
  const rest = globalThis.fetch;
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(input instanceof Request ? input.url : input);
    if (url.searchParams.get("grant_type") !== "pkce") return rest(input, init);
    exchanged.push(JSON.parse(String(init?.body)));
    return Response.json({
      access_token: "token-of-user-ana",
      refresh_token: "refresh-of-user-ana",
      token_type: "bearer",
      expires_in: 3600,
      expires_at: Date.UTC(2100, 0) / 1000,
      user: { ...ana, aud: "authenticated", role: "authenticated" },
    });
  }) as typeof fetch;
  return exchanged;
}

test("Coming back as a member", async () => {
  const leave = spyOn(location, "assign").mockImplementation(() => {});
  try {
    const { unmount } = open();
    await userEvent.click(await button("Continue with Google"));
    await waitFor(() => expect(leave).toHaveBeenCalledTimes(1));
    unmount();

    const exchanged = exchangeCodes();
    await arriveAt("/?code=from-google");
    open(location.href);

    expect(await view(WEEK)).toBeTruthy();
    expect(exchanged).toMatchObject([{ auth_code: "from-google" }]);
    expect(location.href).toBe("http://localhost:5173/");
    expect(currentTabs()).toEqual(["Week"]);
    expect(header().getByText("Family quota")).toBeTruthy();
    expect(
      header().getByRole("img", { name: "Google Antigravity" }),
    ).toBeTruthy();
  } finally {
    leave.mockRestore();
  }
});

test("Signing out from the header", async () => {
  backend.signIn(ana);
  open("/month");
  await view("This month");

  await userEvent.click(header().getByRole("button", { name: "Sign out" }));

  expect(await button("Continue with Google")).toBeTruthy();
  expectNothingOfTheFamily();
  await waitFor(() => expect(localStorage.getItem(SESSION_KEY)).toBeNull());
  expect(backend.requestsTo("auth/logout").map(({ query }) => query)).toEqual([
    { scope: "local" },
  ]);
});

test("The check itself fails: no tabs, no icon, and they can still sign out", async () => {
  backend.signIn(ana);
  backend.fail("members");
  open("/gifts");

  expect((await screen.findByRole("alert")).textContent).toContain(
    "The quota couldn’t be loaded",
  );
  expect(screen.queryByRole("navigation")).toBeNull();
  expect(screen.queryByRole("img", { name: "Google Antigravity" })).toBeNull();
  await userEvent.click(header().getByRole("button", { name: "Sign out" }));

  expect(await button("Continue with Google")).toBeTruthy();
});

test("Changing view", async () => {
  backend.signIn(ana);
  open();
  await view(WEEK);

  for (const [name, heading, path] of [
    ["Gifts", "Gifts", "/gifts"],
    ["Month", "This month", "/month"],
    ["Devices", "My devices", "/devices"],
    ["Week", WEEK, "/"],
  ] as const) {
    await userEvent.click(tab(name));

    expect(await view(heading)).toBeTruthy();
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    expect(currentTabs()).toEqual([name]);
    expect(location.pathname).toBe(path);
  }
});

test("Opening an address directly", async () => {
  backend.signIn(ana);
  open("/month");

  expect(await view("This month")).toBeTruthy();
  expect(currentTabs()).toEqual(["Month"]);
  expect(location.pathname).toBe("/month");
});

test("An address that doesn't exist", async () => {
  backend.signIn(ana);
  open("/nowhere");

  expect(await view(WEEK)).toBeTruthy();
  expect(currentTabs()).toEqual(["Week"]);
  expect(location.pathname).toBe("/");
});

test("Requests waiting", async () => {
  gifts = [
    gift("from-bruno", "bruno", "ana"),
    gift("from-carla", "carla", "ana"),
    gift("own", "ana", "bruno"),
    gift("closed", "bruno", "ana", "declined"),
  ];
  backend.answer("answer_gift", ({ gift_id }) => {
    const found = gifts.find((row) => row.id === gift_id);
    if (found) found.status = "declined";
    return undefined;
  });
  backend.signIn(ana);
  open("/gifts");
  await view("Gifts");

  await waitFor(() =>
    expect(tab("Gifts, 2 requests waiting").textContent).toContain("2"),
  );
  const decline = () => screen.getAllByRole("button", { name: "Decline" });
  await userEvent.click(decline()[0] as HTMLElement);
  await waitFor(() => tab("Gifts, 1 request waiting"));
  await userEvent.click(decline()[0] as HTMLElement);
  await waitFor(() => expect(tab("Gifts").textContent).toBe("Gifts"));
});

test("Switching the language", async () => {
  gifts = [gift("from-bruno", "bruno", "ana")];
  backend.signIn(ana);
  open("/gifts");
  await userEvent.type(
    await screen.findByLabelText("Points, from 1 to 25"),
    "7",
  );

  await userEvent.click(header().getByRole("button", { name: /español/ }));

  expect(await view("Regalos")).toBeTruthy();
  const typed = screen.getByLabelText("Puntos, de 1 a 25");
  expect((typed as HTMLInputElement).value).toBe("7");
  const nav = within(screen.getByRole("navigation", { name: "Vistas" }));
  expect(nav.getAllByRole("link")).toHaveLength(4);
  for (const name of [
    "Semana",
    "Regalos, 1 solicitud pendiente",
    "Mes",
    "Equipos",
  ]) {
    expect(nav.getByRole("link", { name })).toBeTruthy();
  }
  expect(header().getByText("Cuota familiar")).toBeTruthy();
  expect(header().getByRole("button", { name: "Salir" })).toBeTruthy();
  expect(document.documentElement.lang).toBe("es");
});
