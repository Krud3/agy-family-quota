import type { ReactNode } from "react";
import styles from "./StatusMark.module.css";
import { CIRCLE, TRIANGLE } from "./shapes";

export type StatusMarkProps = {
  state: "near" | "reached";
  children: ReactNode;
};

const SHAPES = { near: TRIANGLE, reached: CIRCLE };

export function StatusMark({ state, children }: StatusMarkProps) {
  return (
    <span className={styles.status}>
      <svg aria-hidden="true" className={styles[state]} viewBox="0 0 12 12">
        <path d={SHAPES[state]} />
      </svg>
      {children}
    </span>
  );
}
