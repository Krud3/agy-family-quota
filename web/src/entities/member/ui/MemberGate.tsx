import { type ReactNode, useMemo, useState } from "react";
import { Loading, LoadingFailed, useLoad } from "@/shared/loading";
import { type FamilyRow, familyLoader } from "../api/family";
import { type Reader, ReaderContext } from "../model/member";
import { type Account, useSession } from "../model/use-session";

export type MemberGateProps = {
  /** For a visitor with no session. `unfinished` says that a sign-in was just tried and failed. */
  signedOut: (unfinished: boolean) => ReactNode;
  /** For an account that belongs to no active member. */
  outside: (email: string) => ReactNode;
  /** Goes around the loading state and its error, while it isn't known who the visitor is. */
  waiting: (content: ReactNode) => ReactNode;
  /** For a member. Mounted anew for each account, so its state never passes to another one. */
  children: ReactNode;
};

function readerAmong(rows: FamilyRow[], accountId: string): Reader | null {
  const own = rows.find((row) => row.user_id === accountId);
  if (!own) return null;
  const family = rows.map(({ id, name }) => ({ id, name }));
  return { member: { id: own.id, name: own.name }, family };
}

function MemberOnly({
  account,
  outside,
  waiting,
  children,
}: Omit<MemberGateProps, "signedOut"> & { account: Account }) {
  const [load] = useState(familyLoader);
  const family = useLoad(load);
  const rows = family.status === "ready" ? family.data : null;
  const reader = useMemo(
    () => rows && readerAmong(rows, account.id),
    [rows, account.id],
  );

  if (family.status === "loading") return waiting(<Loading />);
  if (family.status === "failed") {
    return waiting(<LoadingFailed onRetry={family.reload} />);
  }
  if (!reader) return outside(account.email);
  return <ReaderContext value={reader}>{children}</ReaderContext>;
}

/** Shows its children to active members only, with `useMember` and `useFamily` inside. */
export function MemberGate({ signedOut, ...gate }: MemberGateProps) {
  const session = useSession();

  switch (session.status) {
    case "loading":
      return gate.waiting(<Loading />);
    case "failed":
      // Asking again within a minute gets the client's cached failure. A new page starts without it.
      return gate.waiting(<LoadingFailed onRetry={() => location.reload()} />);
    case "signed-out":
      return signedOut(session.unfinished);
    case "signed-in":
      return (
        <MemberOnly
          key={session.account.id}
          account={session.account}
          {...gate}
        />
      );
  }
}
