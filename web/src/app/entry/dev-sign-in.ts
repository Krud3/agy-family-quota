import { supabase } from "@/shared/api";

const LOCAL_HOSTS = ["127.0.0.1", "localhost"];

/**
 * Signs in as the member of the sample family that `?as=<email>` names, and removes it from the
 * address. Only for development: import it under `import.meta.env.DEV`, so the build drops it.
 */
export async function devSignIn(): Promise<void> {
  const address = new URL(location.href);
  const email = address.searchParams.get("as");
  if (!email) return;
  address.searchParams.delete("as");
  history.replaceState(history.state, "", address);

  const { hostname } = new URL(import.meta.env.VITE_SUPABASE_URL ?? "");
  if (!LOCAL_HOSTS.includes(hostname)) {
    throw new Error(`Development sign-in: ${hostname} isn't this machine`);
  }
  const { error } = await supabase.auth.signInWithPassword({
    email,
    password: "sample-family-local-only",
  });
  if (error) {
    throw new Error(`Development sign-in: ${error.message}`, { cause: error });
  }
}
