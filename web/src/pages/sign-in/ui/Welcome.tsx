import type { ReactNode } from "react";
import { LanguageSwitch, useTexts } from "@/shared/i18n";
import { Particles } from "@/shared/particles";
import { LookSwitch } from "@/shared/theme";
import { texts } from "../config/texts";
import styles from "./Welcome.module.css";

export function Welcome({ children }: { children: ReactNode }) {
  const t = useTexts(texts);
  return (
    <div className={styles.page}>
      <Particles variant="sky" />
      <main className={styles.content}>
        <h1 className={styles.title}>{t.title}</h1>
        <p className={styles.intro}>{t.intro}</p>
        {children}
        <div className={styles.switches}>
          <LanguageSwitch variant="names" />
          <LookSwitch />
        </div>
      </main>
    </div>
  );
}
