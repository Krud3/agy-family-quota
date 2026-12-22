import { afterEach, beforeEach, expect, test } from "bun:test";
import { devSignIn } from "@/app/entry/dev-sign-in";
import { supabase } from "@/shared/api";
import { fakeBackend } from "../../../tests/backend";

const backend = fakeBackend();
const ana = { id: "user-ana", email: "ana@example.com" };
const configured = process.env.VITE_SUPABASE_URL;

const signedInAs = async () =>
  (await supabase.auth.getSession()).data.session?.user.email;

beforeEach(() => {
  process.env.VITE_SUPABASE_URL = "http://127.0.0.1:55321";
  backend.account(ana);
});

afterEach(() => {
  process.env.VITE_SUPABASE_URL = configured;
});

test("signs in as the member the address names, and forgets the name", async () => {
  history.replaceState(null, "", "/gifts?as=ana@example.com");
  await devSignIn();

  expect(await signedInAs()).toBe("ana@example.com");
  expect(backend.requestsTo("auth/token")[0]?.body).toMatchObject({
    email: "ana@example.com",
    password: "sample-family-local-only",
  });
  expect(location.href).toBe("http://localhost:5173/gifts");
});

test("does nothing when the address names nobody", async () => {
  await devSignIn();
  expect(backend.requests).toEqual([]);
});

test("says when the sample family doesn't have that member", async () => {
  history.replaceState(null, "", "/?as=nobody@example.com");
  await expect(devSignIn()).rejects.toThrow("Development sign-in");
  expect(location.href).toBe("http://localhost:5173/");
});

test("refuses any database that isn't on this machine", async () => {
  for (const url of [
    "https://project.supabase.co",
    "https://localhost.example.com",
    "http://127.0.0.1.example.com",
  ]) {
    process.env.VITE_SUPABASE_URL = url;
    history.replaceState(null, "", "/?as=ana@example.com");
    await expect(devSignIn()).rejects.toThrow("Development sign-in");
    expect(location.href).toBe("http://localhost:5173/");
  }
  expect(backend.requests).toEqual([]);
});
