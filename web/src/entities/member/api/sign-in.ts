import { supabase } from "@/shared/api";

async function leaveForGoogle(queryParams?: Record<string, string>) {
  try {
    const { error } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: `${location.origin}/`, queryParams },
    });
    return !error;
  } catch {
    return false;
  }
}

/** Sends the visitor to Google. Gives false when they couldn't be sent. */
export function signInWithGoogle(): Promise<boolean> {
  return leaveForGoogle();
}

/** Ends the session on this device. It never rejects, and works with no connection. */
export async function signOut(): Promise<void> {
  await supabase.auth.signOut({ scope: "local" });
}

/** Ends the session on this device, and has Google ask which account to use. */
export async function signInWithAnotherAccount(): Promise<void> {
  // One after the other: signing out also deletes the secret a sign-in under way needs to finish.
  await signOut();
  await leaveForGoogle({ prompt: "select_account" });
}
