import type { ReactNode } from "react";
import styles from "./PageTitle.module.css";

export type PageTitleProps = {
  children: ReactNode;
  intro?: ReactNode;
  className?: string;
};

export function PageTitle({ children, intro, className = "" }: PageTitleProps) {
  return (
    <div className={className}>
      <h1 className={styles.title}>{children}</h1>
      {intro && <p className={styles.intro}>{intro}</p>}
    </div>
  );
}
