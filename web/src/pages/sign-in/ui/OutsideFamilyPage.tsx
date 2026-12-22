import { signInWithAnotherAccount } from "@/entities/member";
import { useTexts } from "@/shared/i18n";
import { Button } from "@/shared/ui";
import { texts } from "../config/texts";
import styles from "./OutsideFamilyPage.module.css";
import { Welcome } from "./Welcome";

export function OutsideFamilyPage({ email }: { email: string }) {
  const t = useTexts(texts);
  return (
    <Welcome>
      <div className={styles.panel}>
        <strong className={styles.title}>{t.outside}</strong>
        <p className={styles.advice}>{t.outsideAdvice(email)}</p>
      </div>
      <Button size="large" onClick={signInWithAnotherAccount}>
        {t.another}
      </Button>
    </Welcome>
  );
}
