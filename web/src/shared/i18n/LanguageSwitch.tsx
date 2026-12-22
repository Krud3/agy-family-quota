import styles from "./LanguageSwitch.module.css";
import { useLanguage } from "./language";

const NAMES = [
  { language: "en", name: "English" },
  { language: "es", name: "Español" },
] as const;

export function LanguageSwitch({
  variant = "code",
}: {
  variant?: "code" | "names";
}) {
  const { language, setLanguage } = useLanguage();

  if (variant === "names") {
    return NAMES.map((option) => (
      <button
        key={option.language}
        type="button"
        className={styles.name}
        lang={option.language}
        aria-pressed={option.language === language}
        onClick={() => setLanguage(option.language)}
      >
        {option.name}
      </button>
    ));
  }

  const other = language === "en" ? "es" : "en";
  const label = other === "es" ? "Cambiar a español" : "Switch to English";
  return (
    <button
      type="button"
      className={styles.code}
      lang={other}
      aria-label={label}
      title={label}
      onClick={() => setLanguage(other)}
    >
      {other.toUpperCase()}
    </button>
  );
}
