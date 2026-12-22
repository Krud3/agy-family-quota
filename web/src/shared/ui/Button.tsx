import { type ComponentProps, useState } from "react";
import styles from "./Button.module.css";

export type ButtonProps = Omit<ComponentProps<"button">, "onClick"> & {
  variant?: "primary" | "outlined" | "inset" | "danger" | "text";
  size?: "small" | "medium" | "large";
  onClick?: () => unknown;
};

function isPending(result: unknown): result is PromiseLike<unknown> {
  return (
    typeof (result as PromiseLike<unknown> | undefined)?.then === "function"
  );
}

export function Button({
  variant = "primary",
  size = "small",
  type = "button",
  className = "",
  disabled,
  onClick,
  ...button
}: ButtonProps) {
  const [running, setRunning] = useState(false);

  async function press() {
    const result = onClick?.();
    if (!isPending(result)) return;
    setRunning(true);
    try {
      await result;
    } finally {
      setRunning(false);
    }
  }

  return (
    <button
      {...button}
      type={type}
      className={`${styles.button} ${styles[size]} ${styles[variant]} ${className}`}
      disabled={disabled || running}
      onClick={press}
    />
  );
}
