import {
  createContext,
  type ReactNode,
  use,
  useLayoutEffect,
  useMemo,
  useSyncExternalStore,
} from "react";
import { useSavedChoice } from "@/shared/i18n";

// public/look.js reads the same key and query before the first paint.
const KEY = "look";
const DEVICE_DARK = "(prefers-color-scheme: dark)";
const LOOKS = ["light", "dark"] as const;

export type Look = (typeof LOOKS)[number];

type LookChoice = { look: Look; setLook: (look: Look) => void };

const LookContext = createContext<LookChoice | null>(null);

function followDevice(changed: () => void) {
  const device = matchMedia(DEVICE_DARK);
  device.addEventListener("change", changed);
  return () => device.removeEventListener("change", changed);
}

export function LookProvider({ children }: { children: ReactNode }) {
  const [saved, setLook] = useSavedChoice(KEY, LOOKS);
  const deviceDark = useSyncExternalStore(
    followDevice,
    () => matchMedia(DEVICE_DARK).matches,
  );
  const look = saved ?? (deviceDark ? "dark" : "light");

  useLayoutEffect(() => {
    document.documentElement.dataset.look = look;
  }, [look]);

  const value = useMemo(() => ({ look, setLook }), [look, setLook]);
  return <LookContext value={value}>{children}</LookContext>;
}

export function useLook() {
  const choice = use(LookContext);
  if (!choice) throw new Error("useLook needs a LookProvider");
  return choice;
}
