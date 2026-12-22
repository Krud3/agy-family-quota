/** What this page does on its own to a session or a sign-in, which the client announces late or never. */
export type Departure =
  "signing-out" | "signed-out" | "going-to-google" | "not-sent-to-google";

const listeners = new Set<(departure: Departure) => void>();

export function announce(departure: Departure) {
  for (const listener of listeners) listener(departure);
}

export function onDeparture(listener: (departure: Departure) => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
