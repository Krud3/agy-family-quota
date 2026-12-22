import { afterEach, beforeEach, describe, expect, spyOn, test } from "bun:test";
import {
  act,
  render,
  screen,
  waitFor,
  waitForElementToBeRemoved,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { StrictMode } from "react";
import { MemberGate } from "@/entities/member";
import { DevicesPage } from "@/pages/devices";
import type { Tables } from "@/shared/api";
import { LanguageProvider } from "@/shared/i18n";
import { fakeBackend } from "../../../../tests/backend";

const KEY = "afq_sample_key";
const WARNING = "It will stop reporting. What it reported still counts.";
const NOT_CREATED = "The key couldn’t be created. Try again.";
const NOT_REVOKED = "It couldn’t be revoked. Try again.";

const ana = { id: "user-ana", email: "ana@example.com" };
const backend = fakeBackend();

const device = (
  name: string,
  { member = "ana", created = "2026-12-04T03:30:00Z", revoked = "" } = {},
): Tables<"devices"> => ({
  id: `id of ${name}`,
  name,
  member_id: member,
  key_hash: "",
  created_at: created,
  revoked_at: revoked || null,
});

const LAPTOP = device("Laptop, WSL");
const DESKTOP = device("Desktop", { created: "2026-12-05T15:00:00Z" });

const open = () =>
  render(
    <StrictMode>
      <LanguageProvider>
        <MemberGate
          signedOut={() => <p>The sign-in page</p>}
          outside={() => <p>Outside the family</p>}
          waiting={(content) => content}
        >
          <DevicesPage />
        </MemberGate>
      </LanguageProvider>
    </StrictMode>,
  );

const button = (name: string | RegExp) => screen.findByRole("button", { name });
const machine = async (name: string) =>
  within(await screen.findByRole("listitem", { name }));
const machines = () =>
  screen
    .queryAllByRole("listitem")
    .map((item) => item.getAttribute("aria-label"));
const keyPanel = async (name: string) =>
  within(await screen.findByRole("region", { name: `The key for ${name}` }));

function createdDevices(...existing: Tables<"devices">[]) {
  const rows = [...existing];
  backend.answer("create_device", ({ name }) => {
    rows.push(device(name, { created: "2026-12-22T15:00:00Z" }));
    backend.rows("devices", rows);
    return [{ device_id: `id of ${name}`, device_key: KEY }];
  });
}

async function add(name: string) {
  const user = userEvent.setup();
  await user.type(await screen.findByLabelText("Name"), name);
  await user.click(await button("Create its key"));
  return user;
}

async function askToRevoke(name: string) {
  const user = userEvent.setup();
  const row = await machine(name);
  await user.click(row.getByRole("button", { name: "Revoke" }));
  return { user, row };
}

let restoreClipboard = () => {};

function refuseToCopy() {
  const spy = spyOn(navigator.clipboard, "writeText").mockRejectedValue(
    new DOMException("Not allowed", "NotAllowedError"),
  );
  restoreClipboard = () => spy.mockRestore();
}

function removeClipboard() {
  const original = Object.getOwnPropertyDescriptor(navigator, "clipboard");
  Object.defineProperty(navigator, "clipboard", {
    value: undefined,
    configurable: true,
  });
  restoreClipboard = () => {
    if (original) Object.defineProperty(navigator, "clipboard", original);
    else Reflect.deleteProperty(navigator, "clipboard");
  };
}

afterEach(() => {
  restoreClipboard();
  restoreClipboard = () => {};
});

beforeEach(() => {
  localStorage.setItem("language", "en");
  backend.signIn(ana);
  backend.rows("members", [
    { id: "ana", name: "Ana", email: ana.email, user_id: ana.id, active: true },
  ]);
  backend.rows("devices", [DESKTOP, LAPTOP]);
});

describe("the member's machines", () => {
  test("Only their own", async () => {
    backend.rows("devices", [
      device("Bruno’s laptop", { member: "bruno" }),
      DESKTOP,
      LAPTOP,
    ]);
    open();

    const laptop = await machine("Laptop, WSL");
    expect(laptop.getByText("Added December 3")).toBeTruthy();
    expect(machines()).toEqual(["Laptop, WSL", "Desktop"]);
  });

  test("Revoked devices", async () => {
    backend.rows("devices", [
      device("Old laptop", { revoked: "2026-12-10T00:00:00Z" }),
      LAPTOP,
    ]);
    open();

    await machine("Laptop, WSL");
    expect(machines()).toEqual(["Laptop, WSL"]);
  });

  test("No machines", async () => {
    backend.rows("devices", []);
    open();

    expect(
      await screen.findByText("No machine reports for you yet."),
    ).toBeTruthy();
    expect(machines()).toEqual([]);
  });

  test("In Spanish", async () => {
    localStorage.setItem("language", "es");
    createdDevices(LAPTOP);
    open();

    const laptop = await machine("Laptop, WSL");
    expect(laptop.getByText("Agregado el 3 de diciembre")).toBeTruthy();
    const user = userEvent.setup();
    await user.type(await screen.findByLabelText("Nombre"), "Torre");
    await user.click(await button("Crear su clave"));

    expect(
      await screen.findByRole("region", { name: "La clave de Torre" }),
    ).toBeTruthy();
    expect(await button("Copiar Clave del equipo")).toBeTruthy();
  });
});

describe("adding a machine", () => {
  test("Creating a key", async () => {
    createdDevices();
    open();
    await add("  Laptop, WSL ");

    const panel = await keyPanel("Laptop, WSL");
    expect(panel.getByText("Address")).toBeTruthy();
    expect(panel.getByText("http://supabase.test")).toBeTruthy();
    expect(panel.getByText("Publishable key")).toBeTruthy();
    expect(panel.getByText("sb_publishable_test")).toBeTruthy();
    expect(panel.getByText("Device key")).toBeTruthy();
    expect(panel.getByText(KEY)).toBeTruthy();
    expect(backend.requestsTo("create_device").map(({ body }) => body)).toEqual(
      [{ name: "Laptop, WSL" }],
    );
    expect(document.activeElement?.getAttribute("aria-label")).toBe(
      "The key for Laptop, WSL",
    );
  });

  test("Creating a key: two quick presses create one device", async () => {
    createdDevices();
    const release = backend.hold("create_device");
    open();
    const user = await add("Tower");
    expect(
      ((await button("Create its key")) as HTMLButtonElement).disabled,
    ).toBe(true);
    const form = screen.getByLabelText("Name").closest("form");
    act(() => {
      form?.requestSubmit();
      form?.requestSubmit();
    });
    await user.click(await button("Create its key"));
    release();

    await keyPanel("Tower");
    expect(backend.requestsTo("create_device")).toHaveLength(1);
  });

  test("Creating a key: a second one doesn't hide the first before it's saved", async () => {
    createdDevices();
    open();
    await add("Tower");
    await keyPanel("Tower");
    await add("Laptop");

    await keyPanel("Laptop");
    expect((await keyPanel("Tower")).getByText(KEY)).toBeTruthy();
  });

  test("Copying", async () => {
    createdDevices();
    open();
    const user = await add("Tower");

    await user.click(await button("Copy Device key"));
    expect(await button("Copied Device key")).toBeTruthy();
    expect(await navigator.clipboard.readText()).toBe(KEY);
    expect(screen.getByRole("status").textContent).toBe("Device key: Copied");

    await user.click(await button("Copy Address"));
    expect(await button("Copied Address")).toBeTruthy();
    expect(await button("Copy Device key")).toBeTruthy();
    expect(await navigator.clipboard.readText()).toBe("http://supabase.test");

    await user.click(await button("Copy Publishable key"));
    expect(await button("Copied Publishable key")).toBeTruthy();
    expect(await navigator.clipboard.readText()).toBe("sb_publishable_test");
  });

  test.each([
    ["rejects", refuseToCopy],
    ["has no clipboard", removeClipboard],
  ])("The browser refuses to copy: it %s", async (_, refuse) => {
    createdDevices();
    open();
    const user = await add("Tower");
    const panel = await keyPanel("Tower");
    refuse();

    await user.click(await button("Copy Device key"));
    expect((await panel.findByRole("alert")).textContent).toBe(
      "The browser didn’t allow it. Select the text and copy it.",
    );
    expect(panel.queryByRole("button", { name: /Copied/ })).toBeNull();
    getSelection()?.selectAllChildren(panel.getByText(KEY));
    expect(getSelection()?.toString()).toBe(KEY);
  });

  test("Once saved", async () => {
    createdDevices(LAPTOP);
    open();
    const user = await add("Tower");
    await user.click(await button("I’ve saved it"));

    expect(screen.queryByText(KEY)).toBeNull();
    await machine("Tower");
    expect(machines()).toEqual(["Laptop, WSL", "Tower"]);
    expect((screen.getByLabelText("Name") as HTMLInputElement).value).toBe("");
  });

  test("Once saved: the machine is listed even when the list can't be refreshed", async () => {
    backend.rows("devices", []);
    backend.answer("create_device", [
      { device_id: "id of Tower", device_key: KEY },
    ]);
    open();
    await screen.findByText("No machine reports for you yet.");
    backend.fail("devices");
    const user = await add("Tower");
    await user.click(await button("I’ve saved it"));

    expect(machines()).toEqual(["Tower"]);
    expect(screen.queryByText("No machine reports for you yet.")).toBeNull();
  });

  test("Once saved: a machine revoked elsewhere doesn't come back", async () => {
    createdDevices(LAPTOP);
    open();
    const user = await add("Tower");
    await user.click(await button("I’ve saved it"));
    await waitFor(() =>
      expect(backend.requestsTo("devices").length).toBeGreaterThan(2),
    );
    await act(() => Bun.sleep(20));
    backend.rows("devices", [LAPTOP]);
    await act(async () => {
      document.dispatchEvent(new Event("visibilitychange"));
      await Bun.sleep(20);
    });

    expect(machines()).toEqual(["Laptop, WSL"]);
  });

  test("The key isn't kept", async () => {
    createdDevices();
    const view = open();
    await add("Tower");
    await screen.findByText(KEY);

    const stored = [localStorage, sessionStorage].flatMap((storage) =>
      Object.keys(storage).map((name) => storage.getItem(name)),
    );
    const kept = [
      ...stored,
      document.cookie,
      location.href,
      JSON.stringify(history.state),
    ].join("\n");
    expect(kept).toContain("ana@example.com");
    expect(kept).not.toContain(KEY);

    view.unmount();
    open();
    await machine("Tower");
    expect(screen.queryByText(KEY)).toBeNull();
  });

  test.each([
    ["empty", ""],
    ["only spaces", "   "],
  ])("No name: %s", async (_, name) => {
    open();
    const user = userEvent.setup();
    const field = await screen.findByLabelText("Name");
    if (name) await user.type(field, name);
    await user.click(await button("Create its key"));

    expect((await screen.findByRole("alert")).textContent).toBe(
      "Give the machine a name.",
    );
    expect(field.getAttribute("aria-invalid")).toBe("true");
    expect(document.activeElement).toBe(field);
    expect(backend.requestsTo("create_device")).toHaveLength(0);
  });

  test("It can't be created", async () => {
    open();
    await machine("Laptop, WSL");
    backend.fail("create_device");
    await add("Tower");

    expect((await screen.findByRole("alert")).textContent).toBe(NOT_CREATED);
    expect((screen.getByLabelText("Name") as HTMLInputElement).value).toBe(
      "Tower",
    );
    expect(machines()).toEqual(["Laptop, WSL", "Desktop"]);
    expect(
      ((await button("Create its key")) as HTMLButtonElement).disabled,
    ).toBe(false);
  });

  test("It can't be created: a device the database did create is listed", async () => {
    open();
    await machine("Laptop, WSL");
    backend.fail("create_device");
    backend.rows("devices", [
      LAPTOP,
      device("Tower", { created: "2026-12-22T15:00:00Z" }),
    ]);
    await add("Tower");

    expect((await screen.findByRole("alert")).textContent).toBe(NOT_CREATED);
    await machine("Tower");
  });
});

describe("revoking a machine", () => {
  test("Confirming: the key still on screen goes with its machine", async () => {
    createdDevices(LAPTOP);
    backend.answer("revoke_device", undefined);
    open();
    await add("Tower");
    await keyPanel("Tower");
    const { user, row } = await askToRevoke("Tower");
    await user.click(row.getByRole("button", { name: "Yes, revoke" }));

    await waitFor(() => expect(machines()).toEqual(["Laptop, WSL"]));
    expect(document.body.textContent).not.toContain(KEY);
  });

  test("Asking first", async () => {
    open();
    const { row } = await askToRevoke("Laptop, WSL");

    expect(row.getByText(WARNING)).toBeTruthy();
    expect(row.getByRole("button", { name: "Yes, revoke" })).toBeTruthy();
    expect(document.activeElement).toBe(
      row.getByRole("button", { name: "Keep it" }),
    );
    expect(backend.requestsTo("revoke_device")).toHaveLength(0);
  });

  test("Confirming", async () => {
    backend.answer("revoke_device", undefined);
    open();
    const { user, row } = await askToRevoke("Laptop, WSL");
    const listed = screen.getByRole("listitem", { name: "Laptop, WSL" });
    await user.click(row.getByRole("button", { name: "Yes, revoke" }));

    if (listed.isConnected) await waitForElementToBeRemoved(listed);
    expect(machines()).toEqual(["Desktop"]);
    expect(backend.requestsTo("revoke_device").map(({ body }) => body)).toEqual(
      [{ device_id: "id of Laptop, WSL" }],
    );
    expect(document.activeElement).toBe(
      screen.getByRole("region", { name: "Machines" }),
    );
    await waitFor(() =>
      expect(backend.requestsTo("devices").length).toBeGreaterThan(2),
    );
  });

  test("Changing their mind", async () => {
    open();
    const { user, row } = await askToRevoke("Laptop, WSL");
    await user.click(row.getByRole("button", { name: "Keep it" }));

    expect(row.queryByText(WARNING)).toBeNull();
    expect(row.getByText("Added December 3")).toBeTruthy();
    expect(document.activeElement).toBe(
      row.getByRole("button", { name: "Revoke" }),
    );
    expect(machines()).toEqual(["Laptop, WSL", "Desktop"]);
    expect(backend.requestsTo("revoke_device")).toHaveLength(0);
  });

  test.each([
    ["the request fails", () => backend.fail("revoke_device"), NOT_REVOKED],
    [
      "the database refuses",
      () =>
        backend.refuse("revoke_device", "This device is not yours", "42501"),
      NOT_REVOKED,
    ],
  ])("It can't be revoked: %s", async (_, breakIt, reason) => {
    breakIt();
    open();
    const { user, row } = await askToRevoke("Laptop, WSL");
    await user.click(row.getByRole("button", { name: "Yes, revoke" }));

    expect((await row.findByRole("alert")).textContent).toBe(reason);
    expect(machines()).toEqual(["Laptop, WSL", "Desktop"]);
    expect(document.activeElement).toBe(
      row.getByRole("button", { name: "Revoke" }),
    );
  });
});
