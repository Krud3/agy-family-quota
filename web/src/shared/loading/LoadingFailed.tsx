import { useTexts } from "@/shared/i18n";
import styles from "./LoadingFailed.module.css";
import { texts } from "./texts";

export function LoadingFailed({ onRetry }: { onRetry: () => void }) {
  const t = useTexts(texts);
  return (
    <div role="alert">
      <h1 className={styles.title}>{t.failed}</h1>
      <p className={styles.advice}>{t.advice}</p>
      <button type="button" className={styles.retry} onClick={onRetry}>
        {t.retry}
      </button>
    </div>
  );
}
