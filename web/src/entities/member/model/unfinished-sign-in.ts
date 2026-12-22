const CALLBACK_PARAMETERS = [
  "error",
  "error_code",
  "error_description",
  "code",
  "access_token",
];

/**
 * Whether the address still holds what a sign-in left there, which it then removes.
 * The client removes the code of one that finished, so what is left didn't finish.
 */
export function takeUnfinishedSignIn(): boolean {
  const unfinished = [location.search, location.hash].some((part) => {
    const parameters = new URLSearchParams(part.replace(/^[?#]/, ""));
    return CALLBACK_PARAMETERS.some((name) => parameters.has(name));
  });
  if (unfinished) {
    history.replaceState(history.state, "", location.pathname);
  }
  return unfinished;
}
