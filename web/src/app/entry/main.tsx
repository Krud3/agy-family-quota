import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "@/app/styles";
import { App } from "@/app/shell";

const root = document.getElementById("root");
if (!root) throw new Error("index.html has no #root element");

if (import.meta.env.DEV) {
  const { devSignIn } = await import("./dev-sign-in");
  await devSignIn();
}

createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
