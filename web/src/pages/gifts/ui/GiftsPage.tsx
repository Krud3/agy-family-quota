import { useGifts } from "@/entities/gift";
import { useTexts } from "@/shared/i18n";
import { Loading, LoadingFailed } from "@/shared/loading";
import { PageTitle } from "@/shared/ui";
import { texts } from "../config/texts";
import { AskPanel } from "./AskPanel";
import styles from "./GiftsPage.module.css";
import { RequestsPanel } from "./RequestsPanel";

export function GiftsPage() {
  const t = useTexts(texts);
  const gifts = useGifts();

  if (gifts.status === "loading") return <Loading />;
  if (gifts.status === "failed") {
    return <LoadingFailed onRetry={gifts.reload} />;
  }

  return (
    <>
      <PageTitle intro={t.intro}>{t.title}</PageTitle>
      <div className={styles.columns}>
        <RequestsPanel {...gifts.data} />
        <AskPanel />
      </div>
    </>
  );
}
