import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import {
  LanguageProvider,
  LanguageSwitch,
  useLanguage,
  useTexts,
} from "@/shared/i18n";

const texts = { en: { week: "Week" }, es: { week: "Semana" } };

function Probe() {
  return (
    <>
      <h1>{useTexts(texts).week}</h1>
      <p>{useLanguage().language}</p>
      <LanguageSwitch />
    </>
  );
}

const open = () =>
  render(
    <LanguageProvider>
      <Probe />
    </LanguageProvider>,
  );

const heading = () => screen.getByRole("heading").textContent;

function deviceLanguage(language: string) {
  Object.defineProperty(navigator, "language", {
    configurable: true,
    get: () => language,
  });
}

const original = Object.getOwnPropertyDescriptor(navigator, "language");

beforeEach(() => {
  document.documentElement.removeAttribute("lang");
});

afterEach(() => {
  if (original) Object.defineProperty(navigator, "language", original);
  else Reflect.deleteProperty(navigator, "language");
});

describe("language", () => {
  test("The first visit with a device in Spanish", () => {
    for (const language of ["es-AR", "es-CO", "es"]) {
      deviceLanguage(language);
      open();

      expect(heading()).toBe("Semana");
      expect(document.documentElement.lang).toBe("es");
      cleanup();
    }
  });

  test("The first visit with a device in another language", () => {
    for (const language of ["en-US", "fr-FR", "pt-BR"]) {
      deviceLanguage(language);
      open();

      expect(heading()).toBe("Week");
      expect(document.documentElement.lang).toBe("en");
      cleanup();
    }
    expect(localStorage.getItem("language")).toBeNull();
  });

  test("Coming back after switching the language", async () => {
    deviceLanguage("en-US");
    open();
    await userEvent.click(
      screen.getByRole("button", { name: "Cambiar a español" }),
    );
    expect(heading()).toBe("Semana");
    expect(document.documentElement.lang).toBe("es");
    cleanup();

    open();
    expect(heading()).toBe("Semana");
    cleanup();

    deviceLanguage("es-CO");
    open();
    await userEvent.click(
      screen.getByRole("button", { name: "Switch to English" }),
    );
    cleanup();

    open();
    expect(heading()).toBe("Week");
  });

  test("the switch with both names marks the current one and switches", async () => {
    deviceLanguage("en-US");
    render(
      <LanguageProvider>
        <LanguageSwitch variant="names" />
      </LanguageProvider>,
    );
    const pressed = (name: string) =>
      screen.getByRole("button", { name }).getAttribute("aria-pressed");

    expect([pressed("English"), pressed("Español")]).toEqual(["true", "false"]);
    await userEvent.click(screen.getByRole("button", { name: "Español" }));
    expect([pressed("English"), pressed("Español")]).toEqual(["false", "true"]);
  });

  test("works and forgets when storage throws", async () => {
    deviceLanguage("en-US");
    const storage = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
    Object.defineProperty(globalThis, "localStorage", {
      configurable: true,
      get: () => {
        throw new Error("SecurityError");
      },
    });
    try {
      open();
      await userEvent.click(
        screen.getByRole("button", { name: "Cambiar a español" }),
      );
      expect(heading()).toBe("Semana");
    } finally {
      if (storage) Object.defineProperty(globalThis, "localStorage", storage);
    }
  });
});
