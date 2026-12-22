import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { join } from "node:path";
import { act, cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { LanguageProvider } from "@/shared/i18n";
import { LookProvider, LookSwitch, useLook } from "@/shared/theme";

const WEB = join(import.meta.dir, "../../..");
const lookScript = await Bun.file(join(WEB, "public/look.js")).text();
const indexHtml = await Bun.file(join(WEB, "index.html")).text();

const originalMatchMedia = globalThis.matchMedia;
let dark = false;
const listeners = new Set<() => void>();

function deviceLook(look: "light" | "dark") {
  dark = look === "dark";
  for (const listener of listeners) listener();
}

beforeEach(() => {
  dark = false;
  listeners.clear();
  document.documentElement.removeAttribute("data-look");
  globalThis.matchMedia = ((query: string) => ({
    media: query,
    get matches() {
      return query === "(prefers-color-scheme: dark)" && dark;
    },
    addEventListener: (_: string, listener: () => void) =>
      listeners.add(listener),
    removeEventListener: (_: string, listener: () => void) =>
      listeners.delete(listener),
  })) as unknown as typeof matchMedia;
});

afterEach(() => {
  globalThis.matchMedia = originalMatchMedia;
});

function Probe() {
  return (
    <>
      <p>{useLook().look}</p>
      <LookSwitch />
    </>
  );
}

const open = () =>
  render(
    <LanguageProvider>
      <LookProvider>
        <Probe />
      </LookProvider>
    </LanguageProvider>,
  );

const shown = () => document.documentElement.dataset.look;
const click = (name: string) =>
  userEvent.click(screen.getByRole("button", { name }));

describe("look", () => {
  test("The first visit", () => {
    deviceLook("dark");
    open();

    expect(shown()).toBe("dark");
    expect(screen.getByRole("paragraph").textContent).toBe("dark");
    expect(localStorage.getItem("look")).toBeNull();
  });

  test("The device changes", () => {
    deviceLook("dark");
    open();

    act(() => deviceLook("light"));

    expect(shown()).toBe("light");
    expect(screen.getByRole("paragraph").textContent).toBe("light");
  });

  test("Switching the look", async () => {
    open();
    expect(shown()).toBe("light");

    await click("Switch to dark mode");
    expect(shown()).toBe("dark");

    await click("Switch to light mode");
    expect(shown()).toBe("light");
    expect(
      screen.getByRole("button", { name: "Switch to dark mode" }),
    ).toBeTruthy();

    act(() => deviceLook("dark"));
    expect(shown()).toBe("light");
  });

  test("Coming back after switching the look", async () => {
    open();
    await click("Switch to dark mode");
    cleanup();
    document.documentElement.removeAttribute("data-look");

    new Function(lookScript)();
    expect(shown()).toBe("dark");
    open();
    expect(shown()).toBe("dark");

    const head = indexHtml.slice(0, indexHtml.indexOf("</head>"));
    expect(head).toContain('<script src="/look.js"></script>');
  });

  test("look.js follows the device when nothing was chosen or storage throws", () => {
    deviceLook("dark");
    new Function(lookScript)();
    expect(shown()).toBe("dark");

    const storage = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
    Object.defineProperty(globalThis, "localStorage", {
      configurable: true,
      get: () => {
        throw new Error("SecurityError");
      },
    });
    try {
      deviceLook("light");
      new Function(lookScript)();
      expect(shown()).toBe("light");
    } finally {
      if (storage) Object.defineProperty(globalThis, "localStorage", storage);
    }
  });

  test("the switch is named in the page's language", () => {
    localStorage.setItem("language", "es");
    open();

    expect(
      screen.getByRole("button", { name: "Cambiar a modo oscuro" }),
    ).toBeTruthy();
  });
});
