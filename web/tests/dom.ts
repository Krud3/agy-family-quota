import { afterEach } from "bun:test";
import { GlobalRegistrator } from "@happy-dom/global-registrator";

process.env.TZ = "America/Bogota";
process.env.VITE_SUPABASE_URL = "http://supabase.test";
process.env.VITE_SUPABASE_PUBLISHABLE_KEY = "sb_publishable_test";

GlobalRegistrator.register({ url: "http://localhost:5173/" });

const { cleanup } = await import("@testing-library/react");

afterEach(() => {
  cleanup();
  localStorage.clear();
  sessionStorage.clear();
  history.replaceState(null, "", "/");
});
