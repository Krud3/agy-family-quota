import {
  isAuthRetryableFetchError,
  type Session as SupabaseSession,
} from "@supabase/supabase-js";
import { useCallback, useEffect, useRef, useState } from "react";
import { supabase } from "@/shared/api";
import { onDeparture } from "./departure";
import { takeUnfinishedSignIn } from "./unfinished-sign-in";

export type Account = { id: string; email: string };

export type Session =
  | { status: "loading" }
  | { status: "failed" }
  | { status: "signed-out"; unfinished: boolean }
  | { status: "signed-in"; account: Account };

async function savedSession() {
  const { data, error } = await supabase.auth.getSession();
  if (isAuthRetryableFetchError(error)) throw error;
  return data.session;
}

function next(
  current: Session,
  session: SupabaseSession | null,
  unfinished: boolean,
): Session {
  if (!session) {
    return current.status === "signed-out" && !unfinished
      ? current
      : { status: "signed-out", unfinished };
  }
  const { id, email = "" } = session.user;
  return current.status === "signed-in" &&
    current.account.id === id &&
    current.account.email === email
    ? current
    : { status: "signed-in", account: { id, email } };
}

function withUnfinished(current: Session, unfinished: boolean): Session {
  return current.status === "signed-out" && current.unfinished !== unfinished
    ? { status: "signed-out", unfinished }
    : current;
}

/** The session, and `check`, which asks the client again: a session can end with no event. */
export function useSession(): { session: Session; check: () => void } {
  const [session, setSession] = useState<Session>({ status: "loading" });
  const checkRef = useRef<() => void>(undefined);

  useEffect(() => {
    let turn = 0;
    let signingOut = false;

    function settle(latest: SupabaseSession | null) {
      const unfinished = takeUnfinishedSignIn();
      setSession((current) => next(current, latest, unfinished));
    }

    async function check() {
      turn += 1;
      const own = turn;
      const superseded = () => own !== turn || signingOut;
      try {
        const saved = await savedSession();
        if (!superseded()) settle(saved);
      } catch {
        if (superseded()) return;
        setSession((current) =>
          current.status === "loading" ? { status: "failed" } : current,
        );
      }
    }

    function checkWhenVisible() {
      if (document.visibilityState === "visible") check();
    }

    const { data } = supabase.auth.onAuthStateChange((event, latest) => {
      // INITIAL_SESSION gives no session when there is one that couldn't be renewed: check tells them apart.
      if (event === "INITIAL_SESSION" || signingOut) return;
      turn += 1;
      settle(latest);
    });
    const stopListening = onDeparture((departure) => {
      switch (departure) {
        case "signing-out":
          signingOut = true;
          setSession((current) => next(current, null, false));
          break;
        case "signed-out":
          signingOut = false;
          check();
          break;
        case "going-to-google":
          setSession((current) => withUnfinished(current, false));
          break;
        case "not-sent-to-google":
          setSession((current) => withUnfinished(current, true));
          break;
      }
    });
    document.addEventListener("visibilitychange", checkWhenVisible);
    checkRef.current = check;
    check();

    return () => {
      turn += 1;
      document.removeEventListener("visibilitychange", checkWhenVisible);
      stopListening();
      data.subscription.unsubscribe();
    };
  }, []);

  const check = useCallback(() => checkRef.current?.(), []);
  return { session, check };
}
