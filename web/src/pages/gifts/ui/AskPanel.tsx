import { type SubmitEvent, useState } from "react";
import { type GiftError, useGiftErrorText, useGifts } from "@/entities/gift";
import { type Member, useFamily, useMember } from "@/entities/member";
import { QUOTA_GROUPS, useGroupNames } from "@/entities/week";
import { useTexts } from "@/shared/i18n";
import { Button, ErrorMessage, Field, Panel, PanelTitle } from "@/shared/ui";
import { texts } from "../config/texts";
import styles from "./AskPanel.module.css";

const INVALID_POINTS = "Ask for 1 to 25 points";

function validPoints(typed: string) {
  const points = /^\d+$/.test(typed) ? Number(typed) : 0;
  return points >= 1 && points <= 25 ? points : null;
}

export function AskPanel() {
  const t = useTexts(texts);
  const reader = useMember();
  const others = useFamily().filter(({ id }) => id !== reader.id);
  const [first] = others;

  return (
    <Panel variant="form" className={styles.panel}>
      <PanelTitle divided={false}>{t.ask}</PanelTitle>
      {first ? <AskForm others={others} first={first} /> : <p>{t.nobody}</p>}
    </Panel>
  );
}

function AskForm({ others, first }: { others: Member[]; first: Member }) {
  const t = useTexts(texts);
  const errorText = useGiftErrorText();
  const groupNames = useGroupNames();
  const { ask } = useGifts();
  const [giverId, setGiverId] = useState(first.id);
  const [group, setGroup] = useState<(typeof QUOTA_GROUPS)[number]>("gemini");
  const [typed, setTyped] = useState("");
  const [sending, setSending] = useState(false);
  const [failure, setFailure] = useState<{
    error: GiftError;
    name: string;
  } | null>(null);

  const giver = others.find(({ id }) => id === giverId) ?? first;
  const reason = failure && errorText(failure.error, failure.name);
  const wrongPoints = failure?.error === INVALID_POINTS;

  async function send(event: SubmitEvent) {
    event.preventDefault();
    if (sending) return;
    const points = validPoints(typed);
    if (points === null) {
      setFailure({ error: INVALID_POINTS, name: giver.name });
      return;
    }
    setFailure(null);
    setSending(true);
    const error = await ask({ giverId: giver.id, group, points });
    if (error) setFailure({ error, name: giver.name });
    else setTyped((now) => (now === typed ? "" : now));
    setSending(false);
  }

  return (
    <form noValidate className={styles.form} onSubmit={send}>
      <Field label={t.from}>
        {(control) => (
          <select
            {...control}
            value={giver.id}
            onChange={(event) => {
              setGiverId(event.target.value);
              setFailure(null);
            }}
          >
            {others.map(({ id, name }) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </select>
        )}
      </Field>
      <Field label={t.group}>
        {(control) => (
          <select
            {...control}
            value={group}
            onChange={(event) => {
              const chosen = QUOTA_GROUPS.find(
                (one) => one === event.target.value,
              );
              if (chosen) setGroup(chosen);
              setFailure(null);
            }}
          >
            {QUOTA_GROUPS.map((one) => (
              <option key={one} value={one}>
                {groupNames[one]}
              </option>
            ))}
          </select>
        )}
      </Field>
      <Field label={t.points} error={wrongPoints && reason}>
        {(control) => (
          <input
            {...control}
            type="number"
            min={1}
            max={25}
            value={typed}
            onChange={(event) => {
              setTyped(event.target.value);
              setFailure(null);
            }}
          />
        )}
      </Field>
      {reason && !wrongPoints && <ErrorMessage>{reason}</ErrorMessage>}
      <Button type="submit" size="medium" disabled={sending}>
        {t.send}
      </Button>
    </form>
  );
}
