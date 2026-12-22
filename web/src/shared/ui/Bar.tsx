import styles from "./Bar.module.css";

export type BarProps = {
  value: number;
  mark?: number;
  scale: number;
  tone?: "near" | "reached";
  label: string;
};

export function Bar({ value, mark, scale, tone, label }: BarProps) {
  const along = (amount: number) => `${Math.min(100, (amount / scale) * 100)}%`;

  return (
    <div role="img" aria-label={label} title={label} className={styles.bar}>
      {mark !== undefined && (
        <div className={styles.track} style={{ width: along(mark) }} />
      )}
      <div
        className={tone ? styles[tone] : styles.fill}
        style={{ width: along(value) }}
      />
      {mark !== undefined && (
        <div className={styles.mark} style={{ left: along(mark) }} />
      )}
    </div>
  );
}
