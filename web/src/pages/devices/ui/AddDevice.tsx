import { type SubmitEvent, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { useTexts } from "@/shared/i18n";
import { Button, ErrorMessage, Field, Panel, PanelTitle } from "@/shared/ui";
import { createDevice, type NewDevice } from "../api/devices";
import { texts } from "../config/texts";
import styles from "./AddDevice.module.css";
import { restoreFocus } from "./focus";

const NAME_LIMIT = 100;

export function AddDevice({
  onCreated,
  onFailed,
}: {
  onCreated: (device: NewDevice) => void;
  onFailed: () => void;
}) {
  const t = useTexts(texts);
  const [name, setName] = useState("");
  const [creating, setCreating] = useState(false);
  const [failure, setFailure] = useState<"nameNeeded" | "notCreated">();
  const isCreating = useRef(false);
  const nameInput = useRef<HTMLInputElement>(null);
  const createButton = useRef<HTMLButtonElement>(null);

  async function create(event: SubmitEvent) {
    event.preventDefault();
    if (isCreating.current) return;
    const trimmed = name.trim();
    if (!trimmed) {
      setFailure("nameNeeded");
      nameInput.current?.focus();
      return;
    }
    isCreating.current = true;
    setCreating(true);
    setFailure(undefined);
    try {
      const device = await createDevice(trimmed);
      setName("");
      setCreating(false);
      onCreated(device);
    } catch {
      flushSync(() => {
        setCreating(false);
        setFailure("notCreated");
      });
      restoreFocus(createButton.current);
      onFailed();
    } finally {
      isCreating.current = false;
    }
  }

  return (
    <Panel variant="form" className={styles.panel}>
      <PanelTitle divided={false}>{t.add}</PanelTitle>
      <form onSubmit={create}>
        <Field label={t.name} error={failure === "nameNeeded" && t.nameNeeded}>
          {(control) => (
            <input
              {...control}
              ref={nameInput}
              type="text"
              autoComplete="off"
              maxLength={NAME_LIMIT}
              placeholder={t.nameExample}
              readOnly={creating}
              value={name}
              onChange={(event) => setName(event.target.value)}
            />
          )}
        </Field>
        {failure === "notCreated" && (
          <ErrorMessage className={styles.error}>{t.notCreated}</ErrorMessage>
        )}
        <Button
          ref={createButton}
          type="submit"
          size="medium"
          className={styles.create}
          disabled={creating}
        >
          {t.create}
        </Button>
      </form>
    </Panel>
  );
}
