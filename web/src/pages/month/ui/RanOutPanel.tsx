import { useGroupNames } from "@/entities/week";
import { useTexts } from "@/shared/i18n";
import { Panel, PanelTitle, Row } from "@/shared/ui";
import type { GroupWeeks } from "../api/months";
import { texts } from "../config/texts";
import styles from "./RanOutPanel.module.css";

export function RanOutPanel({ weeks }: { weeks: GroupWeeks[] }) {
  const t = useTexts(texts);
  const names = useGroupNames();

  return (
    <Panel aria-label={t.ranOut}>
      <PanelTitle>{t.ranOut}</PanelTitle>
      <ul className={styles.list}>
        {weeks.map(({ group, ranOut, ended }) => (
          <li key={group}>
            <Row
              className={styles.row}
              title={names[group]}
              end={<strong>{t.outOf(ranOut, ended)}</strong>}
            />
          </li>
        ))}
      </ul>
    </Panel>
  );
}
