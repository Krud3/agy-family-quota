import { useState } from "react";
import {
  type CurrentGifts,
  type Gift,
  type GiftError,
  useGiftErrorText,
  useGifts,
} from "@/entities/gift";
import { useMember } from "@/entities/member";
import { unusedPoints, useGroupNames } from "@/entities/week";
import { useTexts } from "@/shared/i18n";
import { Button, ErrorMessage, Panel, PanelTitle, Row } from "@/shared/ui";
import { texts } from "../config/texts";
import styles from "./RequestsPanel.module.css";

type Failure = { gift: Gift; error: GiftError };

export function RequestsPanel({ groups, gifts }: CurrentGifts) {
  const t = useTexts(texts);
  const errorText = useGiftErrorText();
  const groupNames = useGroupNames();
  const reader = useMember();
  const { answer, cancel } = useGifts();
  const [running, setRunning] = useState<string[]>([]);
  const [failures, setFailures] = useState<Failure[]>([]);

  const waiting = gifts.filter(
    ({ status, giver, requester }) =>
      status === "pending" && [giver.id, requester.id].includes(reader.id),
  );
  const closed = gifts.filter(({ status }) => status !== "pending");
  const unlisted = failures.filter(
    ({ gift }) => !gifts.some(({ id }) => id === gift.id),
  );

  async function run(gift: Gift, action: () => Promise<GiftError | null>) {
    setRunning((ids) => [...ids, gift.id]);
    setFailures((all) => all.filter((failure) => failure.gift.id !== gift.id));
    const error = await action();
    if (error) setFailures((all) => [...all, { gift, error }]);
    setRunning((ids) => ids.filter((id) => id !== gift.id));
  }

  const isMine = (gift: Gift) => gift.requester.id === reader.id;

  function title(gift: Gift) {
    const group = groupNames[gift.group];
    return isMine(gift)
      ? t.youAsked(gift.giver.name, gift.points, group)
      : t.asksYou(gift.requester.name, gift.points, group);
  }

  function unused(gift: Gift) {
    const own = groups
      .find(({ group }) => group === gift.group)
      ?.shares.find(({ memberId }) => memberId === reader.id);
    return own && t.unused(unusedPoints(own));
  }

  function actions(gift: Gift) {
    const disabled = running.includes(gift.id);
    if (isMine(gift)) {
      return (
        <Button
          variant="outlined"
          disabled={disabled}
          onClick={() => run(gift, () => cancel(gift.id))}
        >
          {t.cancel}
        </Button>
      );
    }
    return (
      <>
        <Button
          variant="outlined"
          disabled={disabled}
          onClick={() => run(gift, () => answer(gift.id, false))}
        >
          {t.decline}
        </Button>
        <Button
          disabled={disabled}
          onClick={() => run(gift, () => answer(gift.id, true))}
        >
          {t.give(gift.points)}
        </Button>
      </>
    );
  }

  function reason({ gift, error }: Failure) {
    const other = isMine(gift) ? gift.giver : gift.requester;
    return (
      <ErrorMessage className={styles.error}>
        {errorText(error, other.name)}
      </ErrorMessage>
    );
  }

  function failureOf(gift: Gift) {
    const failure = failures.find((one) => one.gift.id === gift.id);
    // The answer to a closed request may have been the one that got lost: "try again" would be wrong.
    const outdated = gift.status !== "pending" && failure?.error === "not-sent";
    return failure && !outdated && reason(failure);
  }

  return (
    <Panel className={styles.panel}>
      <PanelTitle>{t.waiting}</PanelTitle>
      {unlisted.map((failure) => (
        <Row
          key={failure.gift.id}
          title={title(failure.gift)}
          weight="semibold"
        >
          {reason(failure)}
        </Row>
      ))}
      {waiting.length > 0 ? (
        <ul aria-label={t.waiting} className={styles.list}>
          {waiting.map((gift) => (
            <li key={gift.id}>
              <Row
                title={title(gift)}
                weight="semibold"
                detail={isMine(gift) ? t.noAnswer : unused(gift)}
                actions={actions(gift)}
              >
                {failureOf(gift)}
              </Row>
            </li>
          ))}
        </ul>
      ) : (
        <p className={styles.empty}>{t.nothingWaiting}</p>
      )}
      {closed.length > 0 && (
        <>
          <PanelTitle className={styles.closed}>{t.closed}</PanelTitle>
          <ul aria-label={t.closed} className={styles.list}>
            {closed.map((gift) => (
              <li key={gift.id}>
                <Row
                  title={t.gift(
                    gift.giver.name,
                    gift.requester.name,
                    gift.points,
                    groupNames[gift.group],
                  )}
                  end={
                    <span className={styles.result}>
                      {gift.status !== "pending" && t[gift.status]}
                    </span>
                  }
                >
                  {failureOf(gift)}
                </Row>
              </li>
            ))}
          </ul>
        </>
      )}
    </Panel>
  );
}
