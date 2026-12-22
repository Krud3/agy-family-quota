import {
  isAuthRetryableFetchError,
  type Session as SupabaseSession,
} from "@supabase/supabase-js";
import { useEffect, useState } from "react";
import { supabase } from "@/shared/api";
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

export function useSession(): Session {
  const [session, setSession] = useState<Session>({ status: "loading" });

  useEffect(() => {
    let waiting = true;

    function settle(latest: SupabaseSession | null) {
      waiting = false;
      const unfinished = takeUnfinishedSignIn();
      setSession((current) => next(current, latest, unfinished));
    }

    const { data } = supabase.auth.onAuthStateChange((event, latest) => {
      // It gives no session when there is one that couldn't be renewed: savedSession tells them apart.
      if (event !== "INITIAL_SESSION") settle(latest);
    });
    savedSession().then(
      (saved) => {
        if (waiting) settle(saved);
      },
      () => {
        if (waiting) setSession({ status: "failed" });
      },
    );

    return () => {
      waiting = false;
      data.subscription.unsubscribe();
    };
  }, []);

  return session;
}
