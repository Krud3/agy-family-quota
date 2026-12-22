import react from "@vitejs/plugin-react";
import { defineConfig, loadEnv } from "vite";

function checkVariables(mode: string) {
  const env = loadEnv(mode, process.cwd());
  for (const name of [
    "VITE_SUPABASE_URL",
    "VITE_SUPABASE_PUBLISHABLE_KEY",
  ] as const) {
    if (!env[name]) throw new Error(`${name} has to be set to build the page`);
  }
  if (!env.VITE_SUPABASE_PUBLISHABLE_KEY?.startsWith("sb_publishable_")) {
    throw new Error(
      "VITE_SUPABASE_PUBLISHABLE_KEY has to be a publishable key, sb_publishable_…: any other could be a secret one, and the build ships it to every browser",
    );
  }
}

export default defineConfig(({ command, mode }) => {
  if (command === "build") checkVariables(mode);
  return {
    plugins: [react()],
    resolve: { tsconfigPaths: true },
    build: { assetsInlineLimit: 0 },
  };
});
