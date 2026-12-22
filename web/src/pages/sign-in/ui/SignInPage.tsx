import { signInWithGoogle } from "@/entities/member";
import { GoogleIcon } from "@/shared/brand";
import { useTexts } from "@/shared/i18n";
import { Button, ErrorMessage } from "@/shared/ui";
import { texts } from "../config/texts";
import styles from "./SignInPage.module.css";
import { Welcome } from "./Welcome";

/** `unfinished` says that the last sign-in failed or was canceled. */
export function SignInPage({ unfinished }: { unfinished: boolean }) {
  const t = useTexts(texts);

  return (
    <Welcome>
      {unfinished && (
        <ErrorMessage className={styles.error}>{t.notSignedIn}</ErrorMessage>
      )}
      <Button size="large" onClick={signInWithGoogle}>
        <span className={styles.google}>
          <GoogleIcon />
          {t.google}
        </span>
      </Button>
    </Welcome>
  );
}
