import type { ReactNode } from "react";
import styles from "./Row.module.css";

export type RowProps = {
  title: ReactNode;
  weight?: "medium" | "semibold" | "bold";
  mark?: ReactNode;
  detail?: ReactNode;
  end?: ReactNode;
  actions?: ReactNode;
  titleWidth?: "wide" | "narrow";
  children?: ReactNode;
  note?: ReactNode;
  className?: string;
};

export function Row({
  title,
  weight,
  mark,
  detail,
  end,
  actions,
  titleWidth = "wide",
  children,
  note,
  className = "",
}: RowProps) {
  const kind = actions ? styles[titleWidth] : styles.figures;

  return (
    <div className={`${styles.row} ${kind} ${className}`}>
      <div className={styles.line}>
        <div className={styles.main}>
          <div className={weight && styles[weight]}>
            {title}
            {mark && <span className={styles.mark}>{mark}</span>}
          </div>
          {detail && <div className={styles.detail}>{detail}</div>}
        </div>
        {end && <div className={styles.end}>{end}</div>}
        {actions && <div className={styles.actions}>{actions}</div>}
      </div>
      {children}
      {note && <div className={styles.note}>{note}</div>}
    </div>
  );
}
