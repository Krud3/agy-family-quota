import { useCallback, useState } from "react";

function read<T extends string>(key: string, choices: readonly T[]) {
  try {
    const saved = localStorage.getItem(key);
    return choices.find((choice) => choice === saved);
  } catch {
    return undefined;
  }
}

export function useSavedChoice<T extends string>(
  key: string,
  choices: readonly T[],
) {
  const [choice, setChoice] = useState(() => read(key, choices));
  const choose = useCallback(
    (next: T) => {
      setChoice(next);
      try {
        localStorage.setItem(key, next);
      } catch {
        // Storage can be blocked or full: the choice then lasts until the page closes.
      }
    },
    [key],
  );
  return [choice, choose] as const;
}
