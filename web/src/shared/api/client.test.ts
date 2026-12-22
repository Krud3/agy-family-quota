import { describe, expect, test } from "bun:test";
import { waitFor } from "@testing-library/react";
import { Refused, supabase, type Tables, unwrap } from "@/shared/api";
import { fakeBackend } from "../../../tests/backend";

const backend = fakeBackend();

const ana = { id: "user-ana", email: "ana@example.com" };

const gift = (over: Partial<Tables<"gifts">>): Tables<"gifts"> => ({
  id: "gift-1",
  giver_id: "ana",
  requester_id: "bruno",
  week_id: "week-1",
  points: 5,
  status: "pending",
  created_at: "2026-12-22T10:00:00Z",
  answered_at: null,
  ...over,
});

const thrownBy = (promise: Promise<unknown>) =>
  promise.then(
    () => undefined,
    (error: unknown) => error,
  );

describe("the client", () => {
  test("signs in with PKCE, so no token travels in the address", async () => {
    const { data } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: { skipBrowserRedirect: true },
    });

    const url = new URL(data.url ?? "");
    expect(url.origin).toBe("http://supabase.test");
    expect(url.searchParams.get("code_challenge")).toBeTruthy();
  });

  test("uses the session saved on the device", async () => {
    backend.signIn(ana);

    const { data } = await supabase.auth.getSession();

    expect(data.session?.user.email).toBe("ana@example.com");
    expect(backend.requests).toEqual([]);
  });

  test("signs in with a password and signs out of this device", async () => {
    backend.account(ana);

    await supabase.auth.signInWithPassword({ ...ana, password: "secret" });
    expect((await supabase.auth.getSession()).data.session?.user.id).toBe(
      "user-ana",
    );

    await supabase.auth.signOut({ scope: "local" });
    expect((await supabase.auth.getSession()).data.session).toBeNull();
    expect(backend.requestsTo("auth/logout")[0]?.query).toEqual({
      scope: "local",
    });
  });
});

describe("unwrap", () => {
  test("gives the rows the query asks for", async () => {
    backend.rows("gifts", [
      gift({ id: "old", week_id: "week-0" }),
      gift({ id: "small", points: 2 }),
      gift({ id: "large", points: 10, week_id: "week-2" }),
      gift({ id: "closed", answered_at: "2026-12-22T11:00:00Z" }),
    ]);

    const rows = await unwrap(
      supabase
        .from("gifts")
        .select("id, points")
        .in("week_id", ["week-1", "week-2"])
        .eq("giver_id", "ana")
        .is("answered_at", null)
        .order("points", { ascending: false }),
    );

    expect(rows).toEqual([
      { id: "large", points: 10 },
      { id: "small", points: 2 },
    ]);
  });

  test("gives null when maybeSingle finds nothing", async () => {
    backend.rows("gifts", []);

    expect(
      await unwrap(supabase.from("gifts").select("*").maybeSingle()),
    ).toBeNull();
  });

  test("calls a function with its arguments", async () => {
    backend.answer("request_gift", ({ points }) => `gift-of-${points}`);

    const args = { giver_id: "bruno", points: 4, quota_group: "gemini" };
    expect(await unwrap(supabase.rpc("request_gift", args))).toBe("gift-of-4");
    expect(backend.requestsTo("request_gift")[0]?.body).toEqual(args);
  });

  test("throws Refused, with its message, when the database refuses", async () => {
    for (const code of ["22023", "42501"]) {
      backend.refuse("cancel_gift", "The request is closed", code);

      const error = await thrownBy(
        unwrap(supabase.rpc("cancel_gift", { gift_id: "gift-1" })),
      );

      expect(error).toBeInstanceOf(Refused);
      expect((error as Refused).message).toBe("The request is closed");
    }
  });

  test("throws a general error for any other failure", async () => {
    for (const breaks of [backend.fail, backend.disconnect]) {
      breaks("cancel_gift");

      const error = await thrownBy(
        unwrap(supabase.rpc("cancel_gift", { gift_id: "gift-1" })),
      );

      expect(error).toBeInstanceOf(Error);
      expect(error).not.toBeInstanceOf(Refused);
    }
  });
});

test("a held answer arrives late, with the rows of when it was asked for", async () => {
  const count = async () =>
    (await unwrap(supabase.from("gifts").select("*"))).length;
  backend.rows("gifts", []);
  const release = backend.hold("gifts");
  const early = count();
  await waitFor(() => expect(backend.requestsTo("gifts")).toHaveLength(1));

  backend.rows("gifts", [gift({})]);
  expect(await count()).toBe(1);

  release();
  expect(await early).toBe(0);
});
