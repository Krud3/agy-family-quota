// A file and not an inline script, so the content security policy needs no exception.
(() => {
  let saved = null;
  try {
    saved = localStorage.getItem("look");
  } catch {
    // Storage can be blocked: the device's look applies.
  }
  const dark =
    saved === "dark" ||
    (saved !== "light" && matchMedia("(prefers-color-scheme: dark)").matches);
  document.documentElement.dataset.look = dark ? "dark" : "light";
})();
