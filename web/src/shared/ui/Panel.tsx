import type { ComponentProps, ReactNode } from "react";
import styles from "./Panel.module.css";

export type PanelProps = ComponentProps<"section"> & {
  variant?: "list" | "form";
};

export function Panel({
  variant = "list",
  className = "",
  ...section
}: PanelProps) {
  return <section {...section} className={`${styles[variant]} ${className}`} />;
}

export type PanelTitleProps = {
  children: ReactNode;
  aside?: ReactNode;
  divided?: boolean;
  className?: string;
};

export function PanelTitle({
  children,
  aside,
  divided = true,
  className = "",
}: PanelTitleProps) {
  return (
    <div className={`${divided ? styles.divided : styles.plain} ${className}`}>
      <h2 className={styles.heading}>{children}</h2>
      {aside && <div>{aside}</div>}
    </div>
  );
}
