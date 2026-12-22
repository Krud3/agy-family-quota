import { useMember } from "@/entities/member";
import { loadWeek } from "@/entities/week";
import { useFormat, useTexts } from "@/shared/i18n";
import { Loading, LoadingFailed, useLoad } from "@/shared/loading";
import { PageTitle } from "@/shared/ui";
import { texts } from "../config/texts";
import { GroupPanel } from "./GroupPanel";
import styles from "./WeekPage.module.css";

export function WeekPage() {
  const t = useTexts(texts);
  const format = useFormat();
  const reader = useMember();
  const week = useLoad(loadWeek);

  if (week.status === "loading") return <Loading />;
  if (week.status === "failed") return <LoadingFailed onRetry={week.reload} />;

  const { groups, readAt } = week.data;
  const own = groups
    .find(({ group }) => group === "gemini")
    ?.shares.find(({ memberId }) => memberId === reader.id);

  return (
    <>
      <PageTitle
        className={readAt ? undefined : styles.unread}
        intro={readAt && t.read(format.ago(readAt))}
      >
        {own
          ? t.headline(format.percent(own.used), format.percent(own.share))
          : t.title}
      </PageTitle>
      <div className={styles.groups}>
        {groups.map((group) => (
          <GroupPanel key={group.group} {...group} />
        ))}
      </div>
      <p className={styles.key}>{t.key}</p>
    </>
  );
}
