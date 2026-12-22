import { MemberName } from "@/entities/member";
import { useFormat, useTexts } from "@/shared/i18n";
import { Panel, PanelTitle } from "@/shared/ui";
import type { MonthMember } from "../api/months";
import { texts } from "../config/texts";
import styles from "./GiftsPanel.module.css";

export function GiftsPanel({ members }: { members: MonthMember[] }) {
  const t = useTexts(texts);
  const format = useFormat();

  return (
    <Panel aria-label={t.pointsGifted}>
      <PanelTitle>{t.pointsGifted}</PanelTitle>
      <table className={styles.table}>
        <thead>
          <tr>
            <th scope="col">{t.member}</th>
            <th scope="col">{t.gave}</th>
            <th scope="col">{t.received}</th>
          </tr>
        </thead>
        <tbody>
          {members.map(({ id, name, pointsGiven, pointsReceived }) => (
            <tr key={id}>
              <th scope="row">
                <MemberName id={id} name={name} />
              </th>
              <td>{format.number(pointsGiven)}</td>
              <td>{format.number(pointsReceived)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </Panel>
  );
}
