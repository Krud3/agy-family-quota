import {
  createContext,
  type ReactNode,
  use,
  useLayoutEffect,
  useMemo,
} from "react";
import { useSavedChoice } from "./saved-choice";

const LANGUAGES = ["en", "es"] as const;

export type Language = (typeof LANGUAGES)[number];

type LanguageChoice = {
  language: Language;
  setLanguage: (language: Language) => void;
};

const LanguageContext = createContext<LanguageChoice | null>(null);

export function LanguageProvider({ children }: { children: ReactNode }) {
  const [saved, setLanguage] = useSavedChoice("language", LANGUAGES);
  const language = saved ?? (navigator.language.startsWith("es") ? "es" : "en");

  useLayoutEffect(() => {
    document.documentElement.lang = language;
  }, [language]);

  const value = useMemo(
    () => ({ language, setLanguage }),
    [language, setLanguage],
  );
  return <LanguageContext value={value}>{children}</LanguageContext>;
}

export function useLanguage() {
  const choice = use(LanguageContext);
  if (!choice) throw new Error("useLanguage needs a LanguageProvider");
  return choice;
}

export function useTexts<T>(texts: { en: T; es: NoInfer<T> }): T {
  return texts[useLanguage().language];
}
