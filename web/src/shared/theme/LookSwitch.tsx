import { useTexts } from "@/shared/i18n";
import styles from "./LookSwitch.module.css";
import { useLook } from "./look";

const texts = {
  en: { toDark: "Switch to dark mode", toLight: "Switch to light mode" },
  es: { toDark: "Cambiar a modo oscuro", toLight: "Cambiar a modo claro" },
};

const SUN =
  "M12 3v1.5M12 19.5V21M3 12h1.5M19.5 12H21M5.6 5.6l1.1 1.1M17.3 17.3l1.1 1.1M18.4 5.6l-1.1 1.1M6.7 17.3l-1.1 1.1";
const MOON = "M20 14.5A8.5 8.5 0 0 1 9.5 4 8.5 8.5 0 1 0 20 14.5Z";

export function LookSwitch() {
  const { look, setLook } = useLook();
  const { toDark, toLight } = useTexts(texts);
  const dark = look === "dark";
  const label = dark ? toLight : toDark;

  return (
    <button
      type="button"
      className={styles.switch}
      aria-label={label}
      title={label}
      onClick={() => setLook(dark ? "light" : "dark")}
    >
      <svg aria-hidden="true" className={styles.icon} viewBox="0 0 24 24">
        {dark && <circle cx="12" cy="12" r="4" />}
        <path d={dark ? SUN : MOON} />
      </svg>
    </button>
  );
}
