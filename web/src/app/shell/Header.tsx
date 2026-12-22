import type { ReactNode } from "react";
import { signOut } from "@/entities/member";
import { AntigravityIcon } from "@/shared/brand";
import { LanguageSwitch, useTexts } from "@/shared/i18n";
import { LookSwitch } from "@/shared/theme";
import { Button } from "@/shared/ui";
import styles from "./Header.module.css";
import { texts } from "./texts";

/** Only a member has `tabs`, and only a member sees the icon. */
export function Header({
  tabs,
  canSignOut,
}: {
  tabs?: ReactNode;
  canSignOut: boolean;
}) {
  const t = useTexts(texts);
  return (
    <header className={styles.header}>
      <div className={styles.content}>
        <div className={styles.name}>
          {tabs && (
            <AntigravityIcon
              label="Google Antigravity"
              className={styles.icon}
            />
          )}
          {t.app}
        </div>
        <div className={styles.actions}>
          <LanguageSwitch />
          <LookSwitch />
          {canSignOut && (
            <Button variant="text" onClick={signOut}>
              {t.signOut}
            </Button>
          )}
        </div>
        {tabs}
      </div>
    </header>
  );
}
