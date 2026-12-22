import { useEffect, useSyncExternalStore } from "react";

export const ADDRESSES = {
  week: "/",
  gifts: "/gifts",
  month: "/month",
  devices: "/devices",
} as const;

export type View = keyof typeof ADDRESSES;

const VIEWS = Object.keys(ADDRESSES) as View[];
const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  window.addEventListener("popstate", listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("popstate", listener);
  };
}

export function goTo(view: View) {
  if (location.pathname === ADDRESSES[view]) return;
  history.pushState(null, "", ADDRESSES[view]);
  for (const listener of listeners) listener();
}

export function useAddress(): View {
  const path = useSyncExternalStore(subscribe, () => location.pathname);
  const view = VIEWS.find((name) => ADDRESSES[name] === path);

  useEffect(() => {
    if (!view) history.replaceState(null, "", ADDRESSES.week);
  }, [view]);

  return view ?? "week";
}
