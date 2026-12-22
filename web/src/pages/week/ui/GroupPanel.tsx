import { MemberName, useMember } from "@/entities/member";
import { type GroupWeek, type Limit, useGroupNames } from "@/entities/week";
import { useFormat, useTexts } from "@/shared/i18n";
import { Bar, Panel, PanelTitle, Row, StatusMark } from "@/shared/ui";
import { texts } from "../config/texts";
import styles from "./GroupPanel.module.css";

const SMALLEST_SCALE = 0.4;

export function GroupPanel({
  group,
  weekId,
  shares,
  weekly,
  fiveHour,
}: GroupWeek) {
  const t = useTexts(texts);
  const format = useFormat();
  const reader = useMember();
  const name = useGroupNames()[group];
  const scale = Math.max(
    SMALLEST_SCALE,
    ...shares.flatMap(({ used, share }) => [used, share]),
  );

  const fiveHourText = ({ remaining, resetsAt }: Limit) => {
    const left = format.percent(remaining);
    return resetsAt
      ? t.fiveHourUntil(left, format.time(resetsAt))
      : t.fiveHour(left);
  };

  return (
    <Panel aria-label={name} className={styles.panel}>
      <PanelTitle
        aside={
          weekly && (
            <>
              <span className={styles.figure}>
                {format.percent(weekly.remaining)}
              </span>{" "}
              <span className={styles.figureLabel}>{t.left}</span>
            </>
          )
        }
      >
        {name}
      </PanelTitle>
      {!weekly && !fiveHour ? (
        <p className={styles.empty}>{t.unreported}</p>
      ) : (
        <>
          {weekId && weekly?.resetsAt && (
            <div className={styles.reset}>
              {t.resets(format.reset(weekly.resetsAt))}
            </div>
          )}
          {weekId ? (
            <ul className={styles.members}>
              {shares.map((member) => {
                const used = format.percent(member.used);
                const share = format.percent(member.share);
                const status =
                  member.state === "reached"
                    ? t.reached
                    : member.state === "near"
                      ? member.memberId === reader.id
                        ? t.nearYou
                        : t.near
                      : null;
                const tone = member.state === "ok" ? undefined : member.state;
                const bar = t.bar(member.name, used, share);
                const gifts = [
                  member.received > 0 &&
                    t.received(Math.round(member.received * 100)),
                  member.given > 0 && t.gave(Math.round(member.given * 100)),
                ].filter((gift) => gift !== false);

                return (
                  <li key={member.memberId}>
                    <Row
                      title={
                        <MemberName id={member.memberId} name={member.name} />
                      }
                      mark={
                        tone && <StatusMark state={tone}>{status}</StatusMark>
                      }
                      end={
                        <>
                          <strong>{used}</strong>{" "}
                          <span className={styles.figureLabel}>
                            {t.of(share)}
                          </span>
                        </>
                      }
                      note={
                        gifts.length > 0 &&
                        gifts.map((gift) => <div key={gift}>{gift}</div>)
                      }
                    >
                      <Bar
                        value={member.used}
                        mark={member.share}
                        scale={scale}
                        tone={tone}
                        label={status ? `${bar}. ${status}` : bar}
                      />
                    </Row>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className={styles.empty}>{t.unused}</p>
          )}
          {fiveHour && (
            <div className={styles.fiveHour}>{fiveHourText(fiveHour)}</div>
          )}
        </>
      )}
    </Panel>
  );
}
