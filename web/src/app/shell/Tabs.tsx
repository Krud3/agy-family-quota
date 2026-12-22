import { useRequestsToAnswer } from "@/entities/gift";
import { useTexts } from "@/shared/i18n";
import { ADDRESSES, Link, type View } from "@/shared/routing";
import styles from "./Tabs.module.css";
import { texts } from "./texts";

const VIEWS = Object.keys(ADDRESSES) as View[];

export function Tabs() {
  const t = useTexts(texts);
  const waiting = useRequestsToAnswer();

  return (
    <nav aria-label={t.views} className={styles.tabs}>
      {VIEWS.map((view) => {
        const count = view === "gifts" ? waiting : 0;
        return (
          <Link
            key={view}
            to={view}
            className={styles.tab}
            aria-label={
              count ? `${t.tabs[view]}, ${t.requestsWaiting(count)}` : undefined
            }
          >
            {t.tabs[view]}
            {count > 0 && <span className={styles.badge}>{count}</span>}
          </Link>
        );
      })}
    </nav>
  );
}
