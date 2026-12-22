import type { ReactNode } from "react";
import styles from "./ErrorMessage.module.css";
import { TRIANGLE } from "./shapes";

export type ErrorMessageProps = {
  children: ReactNode;
  id?: string;
  className?: string;
};

export function ErrorMessage({
  children,
  id,
  className = "",
}: ErrorMessageProps) {
  return (
    <div id={id} role="alert" className={`${styles.error} ${className}`}>
      <svg aria-hidden="true" className={styles.icon} viewBox="0 0 12 12">
        <path d={TRIANGLE} />
      </svg>
      {children}
    </div>
  );
}
