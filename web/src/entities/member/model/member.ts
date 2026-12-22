import { createContext, use } from "react";

export type Member = { id: string; name: string };

export type Reader = { member: Member; family: Member[] };

export const ReaderContext = createContext<Reader | null>(null);

function useReader() {
  const reader = use(ReaderContext);
  if (!reader) throw new Error("Only what is inside MemberGate has a member");
  return reader;
}

/** The member who is reading the page. The same object until their name changes. */
export function useMember(): Member {
  return useReader().member;
}

/** The active members by name, the reader among them. The same array until one changes. */
export function useFamily(): Member[] {
  return useReader().family;
}
