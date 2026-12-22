import { useId, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { Refused } from "@/shared/api";
import { useFormat, useTexts } from "@/shared/i18n";
import { Button, ErrorMessage, Row } from "@/shared/ui";
import { type Device, revokeDevice } from "../api/devices";
import { texts } from "../config/texts";
import styles from "./DeviceRow.module.css";
import { restoreFocus } from "./focus";

type Step = "listed" | "asking" | "revoking";

export function DeviceRow({
  device,
  onRevoked,
}: {
  device: Device;
  onRevoked: () => void;
}) {
  const t = useTexts(texts);
  const format = useFormat();
  const [step, setStep] = useState<Step>("listed");
  const [failure, setFailure] = useState<"notRevoked" | "notYours">();
  const revokeButton = useRef<HTMLButtonElement>(null);
  const keepButton = useRef<HTMLButtonElement>(null);
  const warningId = useId();

  function ask() {
    flushSync(() => {
      setStep("asking");
      setFailure(undefined);
    });
    keepButton.current?.focus();
  }

  function keep() {
    flushSync(() => setStep("listed"));
    revokeButton.current?.focus();
  }

  async function revoke() {
    setStep("revoking");
    try {
      await revokeDevice(device.id);
    } catch (error) {
      flushSync(() => {
        setStep("listed");
        setFailure(error instanceof Refused ? "notYours" : "notRevoked");
      });
      restoreFocus(revokeButton.current);
      return;
    }
    onRevoked();
  }

  const actions =
    step === "listed" ? (
      <Button ref={revokeButton} variant="outlined" onClick={ask}>
        {t.revoke}
      </Button>
    ) : (
      <>
        <Button
          ref={keepButton}
          variant="outlined"
          disabled={step === "revoking"}
          aria-describedby={warningId}
          onClick={keep}
        >
          {t.keep}
        </Button>
        <Button variant="danger" aria-describedby={warningId} onClick={revoke}>
          {t.confirmRevoke}
        </Button>
      </>
    );

  return (
    <li aria-label={device.name}>
      <Row
        title={<span className={styles.name}>{device.name}</span>}
        weight="semibold"
        titleWidth="narrow"
        detail={
          step === "listed" ? (
            t.added(format.day(device.created_at))
          ) : (
            <span id={warningId}>{t.warning}</span>
          )
        }
        actions={actions}
      >
        {failure && (
          <ErrorMessage className={styles.error}>{t[failure]}</ErrorMessage>
        )}
      </Row>
    </li>
  );
}
