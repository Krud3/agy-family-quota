import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "@/app/styles";
import { HomePage } from "@/pages/home";

const root = document.getElementById("root");
if (!root) throw new Error("index.html has no #root element");

createRoot(root).render(
  <StrictMode>
    <HomePage />
  </StrictMode>,
);
