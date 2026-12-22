import { useState } from "react";
import { signInWithGoogle } from "@/entities/member";
import { GoogleIcon } from "@/shared/brand";
import { useTexts } from "@/shared/i18n";
import { Button, ErrorMessage } from "@/shared/ui";
import { texts } from "../config/texts";
import styles from "./SignInPage.module.css";
import { Welcome } from "./Welcome";

/** `unfinished` says that the visitor comes from a sign-in that failed or that they canceled. */
export function SignInPage({ unfinished }: { unfinished: boolean }) {
  const t = useTexts(texts);
  const [failed, setFailed] = useState(unfinished);

  return (
    <Welcome>
      {failed && (
        <ErrorMessage className={styles.error}>{t.notSignedIn}</ErrorMessage>
      )}
      <Button
        size="large"
        onClick={async () => setFailed(!(await signInWithGoogle()))}
      >
        <span className={styles.google}>
          <GoogleIcon />
          {t.google}
        </span>
      </Button>
    </Welcome>
  );
}
