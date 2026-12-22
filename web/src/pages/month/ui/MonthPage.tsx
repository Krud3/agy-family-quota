import { useState } from "react";
import { useFormat, useTexts } from "@/shared/i18n";
import { Loading, LoadingFailed, useLoad } from "@/shared/loading";
import { Button, PageTitle } from "@/shared/ui";
import { loadMonths, type Month } from "../api/months";
import { texts } from "../config/texts";
import { isUnderWay } from "../model/under-way";
import { GiftsPanel } from "./GiftsPanel";
import styles from "./MonthPage.module.css";
import { RankingPanel } from "./RankingPanel";
import { RanOutPanel } from "./RanOutPanel";
import { VerdictPanel } from "./VerdictPanel";

export function MonthPage() {
  const t = useTexts(texts);
  const months = useLoad(loadMonths);

  if (months.status === "loading") return <Loading />;
  if (months.status === "failed") {
    return <LoadingFailed onRetry={months.reload} />;
  }

  const newest = months.data.at(-1);
  if (!newest) return <PageTitle intro={t.empty}>{t.title}</PageTitle>;

  return <Months months={months.data} newest={newest} />;
}

function Months({ months, newest }: { months: Month[]; newest: Month }) {
  const t = useTexts(texts);
  const format = useFormat();
  // Kept by date from the first render, so that a refresh doesn't move the reader.
  const [chosen, setChosen] = useState(newest.month);

  const found = months.findIndex(({ month }) => month === chosen);
  const index = found < 0 ? months.length - 1 : found;
  const shown = months[index] ?? newest;
  const previous = months[index - 1];
  const next = months[index + 1];

  return (
    <>
      <div className={styles.header}>
        <PageTitle>
          {isUnderWay(shown.month)
            ? t.soFar(format.monthName(shown.month))
            : format.monthYear(shown.month)}
        </PageTitle>
        <div className={styles.buttons}>
          <Button
            variant="outlined"
            disabled={!previous}
            onClick={() => previous && setChosen(previous.month)}
          >
            {t.previous}
          </Button>
          <Button
            variant="outlined"
            disabled={!next}
            onClick={() => next && setChosen(next.month)}
          >
            {t.next}
          </Button>
        </div>
      </div>
      <VerdictPanel verdict={shown.verdict} weeks={shown.weeks} />
      <div className={styles.columns}>
        <RankingPanel members={shown.members} />
        <div className={styles.side}>
          <GiftsPanel members={shown.members} />
          <RanOutPanel weeks={shown.weeks} />
        </div>
      </div>
    </>
  );
}
