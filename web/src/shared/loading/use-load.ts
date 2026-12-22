import { useCallback, useEffect, useRef, useState } from "react";

const REFRESH_EVERY = 60_000;

type Outcome<T> =
  { status: "loading" } | { status: "failed" } | { status: "ready"; data: T };

export type Load<T> = Outcome<T> & { reload: () => Promise<void> };

const LOADING = { status: "loading" } as const;

export function useLoad<T>(load: () => Promise<T>): Load<T> {
  const [latest, setLatest] = useState<{
    load: () => Promise<T>;
    outcome: Outcome<T>;
  }>({ load, outcome: LOADING });
  const current = useRef<() => Promise<void>>(undefined);

  useEffect(() => {
    let active = true;
    let started = 0;
    let running = 0;
    let shown = 0;
    const show = (outcome: Outcome<T>) => setLatest({ load, outcome });

    async function request() {
      started += 1;
      running += 1;
      const order = started;
      try {
        const data = await load();
        if (active && order > shown) {
          shown = order;
          show({ status: "ready", data });
        }
      } catch {
        if (active && shown === 0 && running === 1) show({ status: "failed" });
      } finally {
        running -= 1;
      }
    }

    function refresh() {
      if (running === 0 && document.visibilityState === "visible") request();
    }

    current.current = () => {
      if (shown === 0) show(LOADING);
      return request();
    };
    request();
    const timer = setInterval(refresh, REFRESH_EVERY);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      active = false;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [load]);

  const reload = useCallback(async () => current.current?.(), []);
  return { ...(latest.load === load ? latest.outcome : LOADING), reload };
}
