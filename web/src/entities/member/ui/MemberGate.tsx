import { type ReactNode, useState } from "react";
import { Loading, LoadingFailed, useLoad } from "@/shared/loading";
import { familyLoader } from "../api/family";
import { ReaderContext } from "../model/member";
import { type Account, useSession } from "../model/use-session";

export type MemberGateProps = {
  /** For a visitor with no session. `unfinished` says that a sign-in was just tried and failed. */
  signedOut: (unfinished: boolean) => ReactNode;
  /** For an account that belongs to no active member. */
  outside: (email: string) => ReactNode;
  /**
   * Goes around the loading state and its error, while it isn't known who the visitor is.
   * `canSignOut` is false until there may be a session to leave.
   */
  waiting: (content: ReactNode, canSignOut: boolean) => ReactNode;
  /** For a member. Mounted anew for each account, so its state never passes to another one. */
  children: ReactNode;
};

function MemberOnly({
  account,
  onLoaded,
  outside,
  waiting,
  children,
}: Omit<MemberGateProps, "signedOut"> & {
  account: Account;
  onLoaded: () => void;
}) {
  const [load] = useState(() => {
    const loadFamily = familyLoader(account.id);
    return () => loadFamily().finally(onLoaded);
  });
  const family = useLoad(load);

  if (family.status === "loading") return waiting(<Loading />, true);
  if (family.status === "failed") {
    return waiting(<LoadingFailed onRetry={family.reload} />, true);
  }
  if (!family.data) return outside(account.email);
  return <ReaderContext value={family.data}>{children}</ReaderContext>;
}

/** Shows its children to active members only, with `useMember` and `useFamily` inside. */
export function MemberGate({ signedOut, ...gate }: MemberGateProps) {
  const { session, check } = useSession();

  switch (session.status) {
    case "loading":
      return gate.waiting(<Loading />, false);
    case "failed":
      // Asking again within a minute gets the client's cached failure. A new page starts without it.
      return gate.waiting(
        <LoadingFailed onRetry={() => location.reload()} />,
        true,
      );
    case "signed-out":
      return signedOut(session.unfinished);
    case "signed-in":
      return (
        <MemberOnly
          key={session.account.id}
          account={session.account}
          onLoaded={check}
          {...gate}
        />
      );
  }
}
