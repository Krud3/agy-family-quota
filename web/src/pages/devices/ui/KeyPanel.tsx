import { useEffect, useId, useRef, useState } from "react";
import { useTexts } from "@/shared/i18n";
import { Button, ErrorMessage, Panel, PanelTitle } from "@/shared/ui";
import type { NewDevice } from "../api/devices";
import { texts } from "../config/texts";
import styles from "./KeyPanel.module.css";

const PROJECT_URL = import.meta.env.VITE_SUPABASE_URL ?? "";
const PUBLISHABLE_KEY = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ?? "";

type ValueName = "address" | "publishableKey" | "deviceKey";

type Attempt = { name: ValueName; copied: boolean };

export function KeyPanel({
  device,
  onSaved,
}: {
  device: NewDevice;
  onSaved: () => void;
}) {
  const t = useTexts(texts);
  const id = useId();
  const [attempt, setAttempt] = useState<Attempt>();
  const panel = useRef<HTMLElement>(null);
  const title = t.keyOf(device.name);

  useEffect(() => panel.current?.focus(), []);

  const values: { name: ValueName; value: string }[] = [
    { name: "address", value: PROJECT_URL },
    {
      name: "publishableKey",
      value: PUBLISHABLE_KEY,
    },
    { name: "deviceKey", value: device.key },
  ];

  async function copy(name: ValueName, value: string) {
    try {
      await navigator.clipboard.writeText(value);
      setAttempt({ name, copied: true });
    } catch {
      setAttempt({ name, copied: false });
    }
  }

  return (
    <Panel
      ref={panel}
      tabIndex={-1}
      aria-label={title}
      className={styles.panel}
    >
      <PanelTitle divided={false} className={styles.title}>
        {title}
      </PanelTitle>
      <p className={styles.advice}>{t.onlyOnce}</p>
      {values.map(({ name, value }) => {
        const tried = attempt?.name === name ? attempt : undefined;
        return (
          <div key={name} className={styles.value}>
            <span id={`${id}-${name}`} className={styles.name}>
              {t[name]}
            </span>
            <code className={styles.code}>{value}</code>
            <Button
              id={`${id}-${name}-copy`}
              variant="inset"
              aria-labelledby={`${id}-${name}-copy ${id}-${name}`}
              // Returning the promise would disable the button, which loses the keyboard focus.
              onClick={() => {
                copy(name, value);
              }}
            >
              {tried?.copied ? t.copied : t.copy}
            </Button>
            {tried?.copied === false && (
              <ErrorMessage className={styles.error}>
                {t.notCopied}
              </ErrorMessage>
            )}
          </div>
        );
      })}
      <div role="status" className={styles.announcement}>
        {attempt?.copied && `${t[attempt.name]}: ${t.copied}`}
      </div>
      <Button size="medium" className={styles.saved} onClick={onSaved}>
        {t.saved}
      </Button>
    </Panel>
  );
}
