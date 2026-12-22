import { afterEach, describe, expect, setSystemTime, test } from "bun:test";
import { renderHook } from "@testing-library/react";
import type { ReactNode } from "react";
import { LanguageProvider, useFormat } from "@/shared/i18n";

function format(language: "en" | "es") {
  localStorage.setItem("language", language);
  return renderHook(useFormat, {
    wrapper: ({ children }: { children: ReactNode }) => (
      <LanguageProvider>{children}</LanguageProvider>
    ),
  }).result.current;
}

const plain = (text: string) => text.replace(/\s/g, " ");
const reset = "2026-12-29T04:17:00Z";

afterEach(() => {
  setSystemTime();
});

describe("formatters", () => {
  test("in English", () => {
    setSystemTime(new Date("2026-12-22T15:00:00Z"));
    const f = format("en");

    expect(plain(f.reset(reset))).toBe("Monday, December 28 at 11:17 PM");
    expect(plain(f.time("2026-12-22T20:40:00Z"))).toBe("3:40 PM");
    expect(plain(f.day("2026-12-03T15:00:00Z"))).toBe("December 3");
    expect(f.ago("2026-12-22T14:48:00Z")).toBe("12 minutes ago");
    expect(f.ago("2026-12-22T14:00:00Z")).toBe("1 hour ago");
    expect(f.ago("2026-12-20T14:00:00Z")).toBe("2 days ago");
    expect(f.percent(0.24)).toBe("24%");
    expect(f.percent(1 / 6)).toBe("16.7%");
    expect(f.percent(1)).toBe("100%");
    expect(f.monthName("2026-12-01")).toBe("December");
    expect(f.monthYear("2026-11-01")).toBe("November 2026");
    expect(plain(f.dayRange("2026-12-14T15:00:00Z", reset))).toBe(
      "December 14 – 28",
    );
    expect(f.number(1234)).toBe("1,234");
  });

  test("in Spanish", () => {
    setSystemTime(new Date("2026-12-22T15:00:00Z"));
    const f = format("es");

    expect(plain(f.reset(reset))).toBe("lunes, 28 de diciembre, 11:17 p. m.");
    expect(plain(f.time("2026-12-22T20:40:00Z"))).toBe("3:40 p. m.");
    expect(plain(f.day("2026-12-03T15:00:00Z"))).toBe("3 de diciembre");
    expect(f.ago("2026-12-22T14:48:00Z")).toBe("hace 12 minutos");
    expect(f.percent(0.24)).toBe("24%");
    expect(f.percent(1 / 6)).toBe("16,7%");
    expect(f.monthName("2026-12-01")).toBe("Diciembre");
    expect(f.monthYear("2026-11-01")).toBe("Noviembre de 2026");
    expect(plain(f.dayRange("2026-12-14T15:00:00Z", reset))).toBe(
      "14–28 de diciembre",
    );
    expect(f.number(1234)).toBe("1.234");
  });
});
