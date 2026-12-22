import { MemberName } from "@/entities/member";
import { useFormat, useTexts } from "@/shared/i18n";
import { Bar, Panel, PanelTitle, Row } from "@/shared/ui";
import type { MonthMember } from "../api/months";
import { texts } from "../config/texts";
import styles from "./RankingPanel.module.css";

const SMALLEST_SCALE = 0.5;

export function RankingPanel({ members }: { members: MonthMember[] }) {
  const t = useTexts(texts);
  const format = useFormat();
  const parts = members.map(({ costShare }) => costShare);
  const most = Math.max(...parts);
  const least = Math.min(...parts);
  const scale = Math.max(SMALLEST_SCALE, most);

  const tag = (part: number) => {
    if (most === least) return null;
    if (part === most) return t.most;
    return part === least ? t.least : null;
  };

  return (
    <Panel aria-label={t.whoUsed} className={styles.panel}>
      <PanelTitle>{t.whoUsed}</PanelTitle>
      <ul className={styles.list}>
        {members.map(({ id, name, costShare }) => {
          const part = format.percent(costShare);
          const marked = tag(costShare);
          return (
            <li key={id}>
              <Row
                title={<MemberName id={id} name={name} />}
                mark={marked && <span className={styles.tag}>{marked}</span>}
                end={<strong>{part}</strong>}
              >
                <Bar
                  value={costShare}
                  scale={scale}
                  label={t.used(name, part)}
                />
              </Row>
            </li>
          );
        })}
      </ul>
    </Panel>
  );
}
