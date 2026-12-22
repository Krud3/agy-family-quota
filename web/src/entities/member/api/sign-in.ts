import { supabase } from "@/shared/api";
import { announce } from "../model/departure";

let signingOut: Promise<void> | undefined;
let going: Promise<boolean> | undefined;
let asksWhichAccount = false;

async function endSession() {
  announce("signing-out");
  try {
    await supabase.auth.signOut({ scope: "local" });
  } finally {
    signingOut = undefined;
    announce("signed-out");
  }
}

async function openGoogle() {
  announce("going-to-google");
  try {
    const { error } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: {
        redirectTo: `${location.origin}/`,
        queryParams: asksWhichAccount ? { prompt: "select_account" } : {},
      },
    });
    if (error) throw error;
    return true;
  } catch {
    announce("not-sent-to-google");
    return false;
  } finally {
    going = undefined;
  }
}

/**
 * Sends the visitor to Google. Gives false when they couldn't be sent, which `MemberGate` also
 * tells the sign-in page.
 */
export async function signInWithGoogle(): Promise<boolean> {
  // Signing out also deletes the secret that a sign-in under way needs to finish.
  await signingOut;
  going ??= openGoogle();
  return going;
}

/**
 * Ends the session on this device. `MemberGate` shows the visitor as signed out from the start,
 * since the client can take half a minute to finish with no connection.
 */
export function signOut(): Promise<void> {
  signingOut ??= endSession();
  return signingOut;
}

/** Ends the session on this device, and has Google ask which account to use from then on. */
export async function signInWithAnotherAccount(): Promise<void> {
  asksWhichAccount = true;
  await signOut();
  await signInWithGoogle();
}
