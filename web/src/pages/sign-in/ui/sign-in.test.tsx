import {
  afterEach,
  beforeEach,
  describe,
  expect,
  jest,
  type Mock,
  spyOn,
  test,
} from "bun:test";
import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { StrictMode } from "react";
import { MemberGate, useMember } from "@/entities/member";
import { OutsideFamilyPage, SignInPage } from "@/pages/sign-in";
import { supabase } from "@/shared/api";
import { LanguageProvider } from "@/shared/i18n";
import { LookProvider } from "@/shared/theme";
import { fakeBackend } from "../../../../tests/backend";

const SESSION_KEY = "sb-supabase-auth-token";
const NOT_SIGNED_IN = "You weren’t signed in. Try again.";

const ana = { id: "user-ana", email: "ana@example.com" };
const visitor = { id: "user-visitor", email: "visitor@example.com" };

const backend = fakeBackend();
let leave: Mock<typeof location.assign>;

function Quota() {
  return <h1>The week of {useMember().name}</h1>;
}

const open = () =>
  render(
    <StrictMode>
      <LanguageProvider>
        <LookProvider>
          <MemberGate
            signedOut={(unfinished) => <SignInPage unfinished={unfinished} />}
            outside={(email) => <OutsideFamilyPage email={email} />}
            waiting={(content) => <main>{content}</main>}
          >
            <Quota />
          </MemberGate>
        </LookProvider>
      </LanguageProvider>
    </StrictMode>,
  );

/** The client reads the address once, when the page loads: this loads it again. */
async function arriveAt(address: string) {
  history.replaceState(null, "", address);
  Object.assign(supabase.auth, { initializePromise: null });
  await supabase.auth.initialize();
}

const button = (name: string) => screen.findByRole("button", { name });
const destination = () => new URL(String(leave.mock.calls.at(-1)?.[0]));

beforeEach(() => {
  localStorage.setItem("language", "en");
  leave = spyOn(location, "assign").mockImplementation(() => {});
  backend.rows("members", [
    { id: "ana", name: "Ana", email: ana.email, user_id: ana.id, active: true },
  ]);
});

afterEach(() => {
  leave.mockRestore();
});

describe("Signing in", () => {
  test("sends the visitor to Google, to come back to the page's own address", async () => {
    history.replaceState(null, "", "/gifts");
    open();
    await userEvent.click(await button("Continue with Google"));

    await waitFor(() => expect(leave).toHaveBeenCalledTimes(1));
    const url = destination();
    expect(url.origin + url.pathname).toBe(
      "http://supabase.test/auth/v1/authorize",
    );
    expect(url.searchParams.get("provider")).toBe("google");
    expect(url.searchParams.get("redirect_to")).toBe("http://localhost:5173/");
    expect(url.searchParams.get("prompt")).toBeNull();
    expect(backend.requests).toEqual([]);
  });

  test("the page is in Spanish too, and says nothing went wrong", async () => {
    localStorage.setItem("language", "es");
    open();

    expect(await button("Continuar con Google")).toBeTruthy();
    expect(screen.getByRole("heading").textContent).toBe("Cuota familiar");
    expect(screen.queryByRole("alert")).toBeNull();
  });

  test("the visitor can switch the language by name, and the look", async () => {
    open();
    await userEvent.click(await button("Español"));

    expect(await button("Continuar con Google")).toBeTruthy();
    expect(await button("Cambiar a modo oscuro")).toBeTruthy();
  });

  test("a sign-in that can't start says so", async () => {
    leave.mockImplementation(() => {
      throw new Error("The browser refused");
    });
    open();
    await userEvent.click(await button("Continue with Google"));

    expect((await screen.findByRole("alert")).textContent).toBe(NOT_SIGNED_IN);
    leave.mockImplementation(() => {});
    await userEvent.click(await button("Continue with Google"));
    await waitFor(() => expect(screen.queryByRole("alert")).toBeNull());
  });
});

describe("A sign-in that didn't finish", () => {
  const CANCELED =
    "error=access_denied&error_code=access_denied&error_description=Call+555+to+fix+it";

  for (const address of [
    `/?${CANCELED}`,
    `/#${CANCELED}`,
    `/?${CANCELED}#${CANCELED}&sb=`,
  ]) {
    test(`says so once and lets them try again, at ${address}`, async () => {
      await arriveAt(address);
      const { unmount } = open();

      expect((await screen.findByRole("alert")).textContent).toBe(
        NOT_SIGNED_IN,
      );
      expect(document.body.textContent).not.toContain("555");
      expect(location.href).toBe("http://localhost:5173/");
      await userEvent.click(await button("Continue with Google"));
      await waitFor(() => expect(leave).toHaveBeenCalledTimes(1));

      unmount();
      await arriveAt(location.href);
      open();
      await button("Continue with Google");
      expect(screen.queryByRole("alert")).toBeNull();
    });
  }

  test("a code that can't be exchanged says so too", async () => {
    backend.account(ana);
    open();
    await userEvent.click(await button("Continue with Google"));
    await waitFor(() => expect(leave).toHaveBeenCalledTimes(1));

    await arriveAt("/?code=a-code-already-used");
    expect(backend.requestsTo("auth/token")[0]?.query).toEqual({
      grant_type: "pkce",
    });
    open();

    expect((await screen.findByRole("alert")).textContent).toBe(NOT_SIGNED_IN);
    expect(location.href).toBe("http://localhost:5173/");
  });

  test("a code from another browser, which nothing exchanges, says so too", async () => {
    await arriveAt("/?code=from-another-browser");
    open();

    expect((await screen.findByRole("alert")).textContent).toBe(NOT_SIGNED_IN);
    expect(location.href).toBe("http://localhost:5173/");
  });

  test("a member who was signed in already stays in", async () => {
    backend.signIn(ana);
    await arriveAt(`/?${CANCELED}`);
    open();

    expect(await screen.findByText("The week of Ana")).toBeTruthy();
    expect(location.href).toBe("http://localhost:5173/");
  });
});

test("Returning later: a member with a session gets in without signing in", async () => {
  backend.signIn(ana);
  open();

  expect(await screen.findByText("The week of Ana")).toBeTruthy();
  expect(leave).not.toHaveBeenCalled();
});

describe("An account the family doesn't know", () => {
  test("sees that it isn't in the family, with its email, and no view", async () => {
    backend.signIn(visitor);
    open();

    expect(
      await screen.findByText("This account isn’t in the family"),
    ).toBeTruthy();
    expect(
      screen.getByText(
        "You signed in as visitor@example.com. Ask the family’s owner to add that email, or use another account.",
      ),
    ).toBeTruthy();
    expect(screen.queryByText(/The week of/)).toBeNull();
    expect(
      screen.queryByRole("button", { name: "Continue with Google" }),
    ).toBeNull();
  });

  test("in Spanish", async () => {
    localStorage.setItem("language", "es");
    backend.signIn(visitor);
    open();

    expect(
      await screen.findByText("Esta cuenta no está en la familia"),
    ).toBeTruthy();
    expect(
      screen.getByText(
        "Entraste como visitor@example.com. Pide a quien administra la familia que agregue ese correo, o usa otra cuenta.",
      ),
    ).toBeTruthy();
    expect(await button("Usar otra cuenta")).toBeTruthy();
  });
});

describe("Using another account", () => {
  test("ends that session, and Google asks which account to use", async () => {
    backend.signIn(visitor);
    open();
    const release = backend.hold("auth/logout");
    await userEvent.click(await button("Use another account"));

    await button("Continue with Google");
    expect(leave).not.toHaveBeenCalled();
    release();
    await waitFor(() => expect(leave).toHaveBeenCalledTimes(1));
    expect(localStorage.getItem(SESSION_KEY)).toBeNull();
    expect(backend.requestsTo("auth/logout")[0]?.query).toEqual({
      scope: "local",
    });
    expect(destination().searchParams.get("prompt")).toBe("select_account");
    expect(destination().searchParams.get("redirect_to")).toBe(
      "http://localhost:5173/",
    );
    expect(screen.queryByText(/visitor@example.com/)).toBeNull();
  });
});

describe("Using another account, when something goes wrong", () => {
  test("says so when Google can't be opened, and still asks which account", async () => {
    backend.signIn(visitor);
    open();
    leave.mockImplementation(() => {
      throw new Error("The browser refused");
    });
    await userEvent.click(await button("Use another account"));

    expect((await screen.findByRole("alert")).textContent).toBe(NOT_SIGNED_IN);

    leave.mockClear();
    leave.mockImplementation(() => {});
    await userEvent.click(await button("Continue with Google"));
    await waitFor(() => expect(leave).toHaveBeenCalledTimes(1));
    expect(destination().searchParams.get("prompt")).toBe("select_account");
  });

  test("the other button also asks which account, once the session has ended", async () => {
    backend.signIn(visitor);
    open();
    const release = backend.hold("auth/logout");
    await userEvent.click(await button("Use another account"));
    await userEvent.click(await button("Continue with Google"));
    expect(leave).not.toHaveBeenCalled();

    release();
    await waitFor(() => expect(leave).toHaveBeenCalled());
    await act(() => Bun.sleep(20));
    expect(leave).toHaveBeenCalledTimes(1);
    expect(destination().searchParams.get("prompt")).toBe("select_account");
  });
});

test("the sign-in page follows what it's told about the last sign-in", () => {
  const page = (unfinished: boolean) => (
    <LanguageProvider>
      <LookProvider>
        <SignInPage unfinished={unfinished} />
      </LookProvider>
    </LanguageProvider>
  );
  const { rerender } = render(page(false));
  expect(screen.queryByRole("alert")).toBeNull();

  rerender(page(true));
  expect(screen.getByRole("alert").textContent).toBe(NOT_SIGNED_IN);

  rerender(page(false));
  expect(screen.queryByRole("alert")).toBeNull();
});

describe("The check itself fails", () => {
  test("shows the loading error, and never that the account is outside", async () => {
    backend.signIn(ana);
    backend.fail("members");
    open();

    expect((await screen.findByRole("alert")).textContent).toContain(
      "The quota couldn’t be loaded",
    );
    expect(screen.queryByText("This account isn’t in the family")).toBeNull();

    backend.rows("members", [
      {
        id: "ana",
        name: "Ana",
        email: ana.email,
        user_id: ana.id,
        active: true,
      },
    ]);
    await userEvent.click(await button("Try again"));
    expect(await screen.findByText("The week of Ana")).toBeTruthy();
  });

  test("a session that can't be renewed with no connection isn't a sign-out", async () => {
    const reload = spyOn(location, "reload").mockImplementation(() => {});
    backend.signIn({ ...ana, id: "user-offline" });
    const session = JSON.parse(localStorage.getItem(SESSION_KEY) ?? "");
    localStorage.setItem(
      SESSION_KEY,
      JSON.stringify({ ...session, expires_at: 1 }),
    );
    backend.disconnect("auth/token");
    jest.useFakeTimers();
    try {
      open();
      for (let second = 0; second < 40; second += 1) {
        await act(async () => {
          jest.advanceTimersByTime(1000);
        });
      }
    } finally {
      jest.useRealTimers();
    }

    expect((await screen.findByRole("alert")).textContent).toContain(
      "The quota couldn’t be loaded",
    );
    expect(localStorage.getItem(SESSION_KEY)).not.toBeNull();
    await userEvent.click(await button("Try again"));
    expect(reload).toHaveBeenCalledTimes(1);
    reload.mockRestore();
  });
});
