import { useTexts } from "@/shared/i18n";
import styles from "./Loading.module.css";
import { texts } from "./texts";

const ROWS = [1, 2, 3, 4];

export function Loading() {
  const t = useTexts(texts);
  return (
    <div role="status" className={styles.loading}>
      <p className={styles.text}>{t.loading}</p>
      {ROWS.map((row) => (
        <div key={row} aria-hidden="true" className={styles.row}>
          <div className={styles.label} />
          <div className={styles.bar} />
        </div>
      ))}
    </div>
  );
}
