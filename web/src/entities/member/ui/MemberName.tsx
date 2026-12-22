import { useTexts } from "@/shared/i18n";
import { type Member, useMember } from "../model/member";
import styles from "./MemberName.module.css";

const texts = { en: { you: "you" }, es: { you: "tú" } };

/** A member's name, with the reader's own marked. */
export function MemberName({ id, name }: Member) {
  const { you } = useTexts(texts);
  if (useMember().id !== id) return <span className={styles.name}>{name}</span>;
  return (
    <span className={styles.reader}>
      {name} ({you})
    </span>
  );
}
