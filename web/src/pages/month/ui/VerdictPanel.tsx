import { useId } from "react";
import { useGroupNames } from "@/entities/week";
import { useTexts } from "@/shared/i18n";
import { Particles } from "@/shared/particles";
import type { GroupWeeks, Verdict } from "../api/months";
import { texts } from "../config/texts";
import styles from "./VerdictPanel.module.css";

export function VerdictPanel({
  verdict,
  weeks,
}: {
  verdict: Verdict;
  weeks: GroupWeeks[];
}) {
  const t = useTexts(texts);
  const names = useGroupNames();
  const heading = useId();

  const reason = () => {
    if (verdict === "move_down") return t.movedDown;
    if (verdict === "not_enough_data") return t.tooEarly;
    const [most] = weeks.toSorted((one, other) => other.ranOut - one.ranOut);
    if (!most?.ranOut) return t.noneRanOut;
    const sentence = verdict === "move_up" ? t.movedUp : t.stayed;
    return sentence(names[most.group], most.ranOut, most.ended);
  };

  return (
    <section aria-labelledby={heading} className={styles.panel}>
      <div className={styles.text}>
        <h2 id={heading} className={styles.verdict}>
          {t.verdict[verdict]}
        </h2>
        <p className={styles.reason}>{reason()}</p>
      </div>
      <Particles variant="verdict" className={styles.particles} />
    </section>
  );
}
