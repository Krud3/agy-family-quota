import { beforeEach, describe, expect, jest, test } from "bun:test";
import { createClient } from "@supabase/supabase-js";
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useEffect } from "react";
import {
  MemberGate,
  MemberName,
  signOut,
  useFamily,
  useMember,
} from "@/entities/member";
import { supabase, type Tables, unwrap } from "@/shared/api";
import { LanguageProvider } from "@/shared/i18n";
import { useLoad } from "@/shared/loading";
import { type Account, fakeBackend } from "../../../../tests/backend";

const SESSION_KEY = "sb-supabase-auth-token";

const ana = { id: "user-ana", email: "ana@example.com" };
const bruno = { id: "user-bruno", email: "bruno@example.com" };

const backend = fakeBackend();
const otherTab = createClient("http://supabase.test", "sb_publishable_test", {
  auth: { flowType: "pkce", autoRefreshToken: false },
});

const row = (name: string, account: Account | null, active = true) => ({
  id: name.toLowerCase(),
  name,
  email: `${name.toLowerCase()}@example.com`,
  user_id: account?.id ?? null,
  active,
});
const FAMILY = [row("Bruno", bruno), row("Ana", ana), row("Carla", null)];

const device = (name: string): Tables<"devices"> => ({
  id: name,
  name,
  member_id: "ana",
  key_hash: "",
  created_at: "2026-12-01T00:00:00Z",
  revoked_at: null,
});

const loadDevices = () => unwrap(supabase.from("devices").select("name"));

let opened: string[] = [];
let families: string[] = [];

function View() {
  const member = useMember();
  const family = useFamily();
  const devices = useLoad(loadDevices);

  useEffect(() => {
    opened.push(member.name);
  }, [member]);

  useEffect(() => {
    families.push(family.map(({ name }) => name).join());
  }, [family]);

  return (
    <>
      <h1>{member.name}</h1>
      <p>
        {devices.status === "ready"
          ? devices.data.map(({ name }) => name).join()
          : `devices ${devices.status}`}
      </p>
      <ul>
        {family.map(({ id, name }) => (
          <li key={id}>
            <MemberName id={id} name={name} />
          </li>
        ))}
      </ul>
      <button type="button" onClick={signOut}>
        Sign out
      </button>
    </>
  );
}

const open = () =>
  render(
    <MemberGate
      signedOut={() => <p>The sign-in page</p>}
      outside={(email) => <p>{email} is outside</p>}
      waiting={(content) => <main>{content}</main>}
    >
      <View />
    </MemberGate>,
    { wrapper: LanguageProvider },
  );

const becomeVisible = () =>
  act(async () => {
    document.dispatchEvent(new Event("visibilitychange"));
    await Bun.sleep(20);
  });

function expireSession() {
  const session = JSON.parse(localStorage.getItem(SESSION_KEY) ?? "");
  localStorage.setItem(
    SESSION_KEY,
    JSON.stringify({ ...session, expires_at: 1 }),
  );
}

async function tokenRefreshedInAnotherTab() {
  const session = JSON.parse(localStorage.getItem(SESSION_KEY) ?? "");
  const received = Promise.withResolvers<void>();
  const { data } = supabase.auth.onAuthStateChange((event) => {
    if (event === "TOKEN_REFRESHED") received.resolve();
  });
  const channel = new BroadcastChannel(SESSION_KEY);
  channel.postMessage({ event: "TOKEN_REFRESHED", session });
  await act(() => received.promise);
  channel.close();
  data.subscription.unsubscribe();
}

const names = () =>
  screen.getAllByRole("listitem").map((item) => item.textContent);

beforeEach(() => {
  opened = [];
  families = [];
  localStorage.setItem("language", "en");
  backend.rows("members", FAMILY);
  backend.rows("devices", [device("Ana's laptop")]);
});

describe("who the member is", () => {
  test("the views know the member and the family, by name", async () => {
    backend.signIn(ana);
    open();

    expect((await screen.findByRole("heading")).textContent).toBe("Ana");
    expect(names()).toEqual(["Ana (you)", "Bruno", "Carla"]);
  });

  test("the reader is marked in Spanish too", async () => {
    localStorage.setItem("language", "es");
    backend.signIn(bruno);
    open();

    await screen.findByRole("heading");
    expect(names()).toEqual(["Ana", "Bruno (tú)", "Carla"]);
  });

  test("a member who is no longer active is outside, and isn't in the family", async () => {
    backend.rows("members", [row("Ana", ana, false), row("Bruno", bruno)]);
    backend.signIn(ana);
    const { unmount } = open();
    expect(await screen.findByText("ana@example.com is outside")).toBeTruthy();
    unmount();

    backend.signIn(bruno);
    open();
    await screen.findByRole("heading");
    expect(names()).toEqual(["Bruno (you)"]);
  });

  test("asking who the member is outside the gate is a mistake", () => {
    const report = console.error;
    console.error = () => {};
    try {
      expect(() => render(<View />, { wrapper: LanguageProvider })).toThrow(
        "MemberGate",
      );
    } finally {
      console.error = report;
    }
  });
});

describe("The session ends elsewhere", () => {
  test("signing out in another tab leaves the sign-in page and no family data", async () => {
    backend.signIn(ana);
    open();
    await screen.findByText("Ana's laptop");

    await otherTab.auth.signOut({ scope: "local" });

    expect(await screen.findByText("The sign-in page")).toBeTruthy();
    expect(document.body.textContent).toBe("The sign-in page");
  });

  test("an answer that arrives after the session ended shows nothing", async () => {
    backend.signIn(ana);
    const release = backend.hold("devices");
    open();
    await screen.findByText("devices loading");

    await otherTab.auth.signOut({ scope: "local" });
    await screen.findByText("The sign-in page");
    await act(async () => release());

    expect(document.body.textContent).toBe("The sign-in page");
  });
});

describe("The session ends elsewhere, and nothing announces it", () => {
  test("coming back to the page finds that the saved session is gone", async () => {
    backend.signIn(ana);
    open();
    await screen.findByText("Ana's laptop");

    localStorage.clear();
    backend.refuse("members", "permission denied for table members", "42501");
    await becomeVisible();

    expect(document.body.textContent).toBe("The sign-in page");
  });

  test("coming back finds it even while the family is still being asked for", async () => {
    backend.signIn(ana);
    open();
    await screen.findByText("Ana's laptop");
    const release = backend.hold("members");
    await becomeVisible();
    expect(backend.requestsTo("members")).toHaveLength(2);

    localStorage.clear();
    await becomeVisible();

    expect(document.body.textContent).toBe("The sign-in page");
    await act(async () => release());
  });

  test("a page that stays open finds it at the next refresh", async () => {
    jest.useFakeTimers();
    try {
      backend.signIn(ana);
      open();
      for (let turn = 0; turn < 20; turn += 1) await act(async () => {});
      expect(screen.getByText("Ana's laptop")).toBeTruthy();

      localStorage.clear();
      backend.refuse("members", "permission denied for table members", "42501");
      await act(async () => {
        jest.advanceTimersByTime(60_000);
      });
      for (let turn = 0; turn < 20; turn += 1) await act(async () => {});

      expect(document.body.textContent).toBe("The sign-in page");
    } finally {
      jest.useRealTimers();
    }
  });
});

describe("another account takes over", () => {
  test("nothing of the previous account is on screen while the new one loads", async () => {
    backend.signIn(ana);
    open();
    await screen.findByText("Ana's laptop");

    backend.account(bruno);
    backend.rows("devices", [device("Bruno's desktop")]);
    const releaseMembers = backend.hold("members");
    const releaseDevices = backend.hold("devices");
    await otherTab.auth.signInWithPassword({ ...bruno, password: "any" });

    expect(await screen.findByRole("status")).toBeTruthy();
    expect(document.body.textContent).toBe("Loading the quota");

    await act(async () => releaseMembers());
    expect((await screen.findByRole("heading")).textContent).toBe("Bruno");
    expect(screen.getByText("devices loading")).toBeTruthy();
    expect(names()).toEqual(["Ana", "Bruno (you)", "Carla"]);

    await act(async () => releaseDevices());
    expect(await screen.findByText("Bruno's desktop")).toBeTruthy();
    expect(opened).toEqual(["Ana", "Bruno"]);
  });
});

describe("the same account goes on", () => {
  test("a token refresh reloads nothing and never shows the loading state", async () => {
    backend.signIn(ana);
    open();
    await screen.findByText("Ana's laptop");
    const asked = backend.requests.length;
    const heading = screen.getByRole("heading");

    await tokenRefreshedInAnotherTab();

    expect(screen.getByRole("heading")).toBe(heading);
    expect(screen.getByText("Ana's laptop")).toBeTruthy();
    expect(backend.requests.length).toBe(asked);
    expect(opened).toEqual(["Ana"]);
  });

  test("refreshing the family keeps the same member, so no view starts over", async () => {
    backend.signIn(ana);
    open();
    await screen.findByText("Ana's laptop");

    await becomeVisible();

    expect(backend.requestsTo("members")).toHaveLength(2);
    expect(opened).toEqual(["Ana"]);
    expect(families).toEqual(["Ana,Bruno,Carla"]);
  });

  test("another member's row changing starts over only what reads it", async () => {
    backend.signIn(ana);
    open();
    await screen.findByText("Ana's laptop");

    const carla = { id: "user-carla", email: "carla@example.com" };
    backend.rows("members", [
      row("Bruno", bruno),
      row("Ana", ana),
      row("Carla", carla),
    ]);
    await becomeVisible();
    expect(backend.requestsTo("members")).toHaveLength(2);
    expect(families).toEqual(["Ana,Bruno,Carla"]);

    backend.rows("members", [row("Bruno", bruno), row("Ana", ana)]);
    await becomeVisible();
    expect(names()).toEqual(["Ana (you)", "Bruno"]);
    expect(families).toEqual(["Ana,Bruno,Carla", "Ana,Bruno"]);
    expect(opened).toEqual(["Ana"]);
  });
});

describe("signing out", () => {
  test("ends the session on this device only", async () => {
    backend.signIn(ana);
    open();
    await userEvent.click(await screen.findByText("Sign out"));

    expect(await screen.findByText("The sign-in page")).toBeTruthy();
    expect(localStorage.getItem(SESSION_KEY)).toBeNull();
    expect(backend.requestsTo("auth/logout")[0]?.query).toEqual({
      scope: "local",
    });
  });

  test("works with no connection", async () => {
    backend.signIn(ana);
    open();
    const button = await screen.findByText("Sign out");
    backend.disconnect("auth/logout");
    await userEvent.click(button);

    expect(await screen.findByText("The sign-in page")).toBeTruthy();
    expect(localStorage.getItem(SESSION_KEY)).toBeNull();
  });

  test("shows the sign-in page at once, though an expired session takes long to end", async () => {
    const expired = { id: "user-expired", email: "ana@example.com" };
    backend.rows("members", [row("Ana", expired)]);
    backend.signIn(expired);
    open();
    const button = await screen.findByText("Sign out");
    expireSession();
    const release = backend.hold("auth/token");

    try {
      await userEvent.click(button);
      expect(document.body.textContent).toBe("The sign-in page");

      await tokenRefreshedInAnotherTab();
      await becomeVisible();
      expect(document.body.textContent).toBe("The sign-in page");
    } finally {
      await act(async () => release());
    }
    await waitFor(() => expect(localStorage.getItem(SESSION_KEY)).toBeNull());
    expect(document.body.textContent).toBe("The sign-in page");
  });

  test("an expired session leaves the device with no connection too", async () => {
    const offline = { id: "user-signs-out-offline", email: "ana@example.com" };
    backend.rows("members", [row("Ana", offline)]);
    backend.signIn(offline);
    open();
    const button = await screen.findByText("Sign out");
    expireSession();
    backend.disconnect("auth/token");

    let atOnce: string | null = null;
    jest.useFakeTimers();
    try {
      fireEvent.click(button);
      await act(async () => {});
      atOnce = document.body.textContent;
      for (let second = 0; second < 40; second += 1) {
        await act(async () => {
          jest.advanceTimersByTime(1000);
        });
      }
    } finally {
      jest.useRealTimers();
    }

    expect(atOnce).toBe("The sign-in page");
    expect(localStorage.getItem(SESSION_KEY)).toBeNull();
    expect(document.body.textContent).toBe("The sign-in page");
  });
});
