import { useMemo } from "react";
import { type Language, useLanguage } from "./language";

const LOCALES: Record<Language, string> = { en: "en-US", es: "es-CO" };
const MINUTE = 60_000;

function capitalized(text: string) {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function formatters(locale: string) {
  const date = (options: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat(locale, options);
  const reset = date({
    weekday: "long",
    month: "long",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
  const time = date({ hour: "numeric", minute: "2-digit" });
  const day = date({ month: "long", day: "numeric" });
  const monthName = date({ month: "long", timeZone: "UTC" });
  const monthYear = date({ month: "long", year: "numeric", timeZone: "UTC" });
  const relative = new Intl.RelativeTimeFormat(locale);
  const number = new Intl.NumberFormat(locale);
  const decimal = new Intl.NumberFormat(locale, { maximumFractionDigits: 1 });

  return {
    reset: (at: string) => reset.format(new Date(at)),
    time: (at: string) => time.format(new Date(at)),
    day: (at: string) => day.format(new Date(at)),
    dayRange: (from: string, to: string) =>
      day.formatRange(new Date(from), new Date(to)),
    ago: (at: string) => {
      const elapsed = Math.max(0, Date.now() - Date.parse(at));
      const minutes = Math.floor(elapsed / MINUTE);
      if (minutes < 60) return relative.format(-minutes, "minute");
      const hours = Math.floor(minutes / 60);
      if (hours < 24) return relative.format(-hours, "hour");
      return relative.format(-Math.floor(hours / 24), "day");
    },
    monthName: (month: string) =>
      capitalized(monthName.format(new Date(month))),
    monthYear: (month: string) =>
      capitalized(monthYear.format(new Date(month))),
    // Intl's percent style puts a space before the sign in Spanish on some engines.
    percent: (fraction: number) => `${decimal.format(fraction * 100)}%`,
    number: (value: number) => number.format(value),
  };
}

export function useFormat() {
  const { language } = useLanguage();
  return useMemo(() => formatters(LOCALES[language]), [language]);
}
