import { readFileSync } from "node:fs";
import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { loadSeoConfig, seo } from "./seo-plugin.js";

export default defineConfig(async ({ mode }) => {
  // Reads .env, .env.local, .env.[mode] (keys listed in .env.example) plus process environment
  // variables, which take precedence. Empty prefix: config-only, nothing is exposed to client code.
  const env = loadEnv(mode, process.cwd(), "");
  const siteUrl = (env.SITE_URL || "").replace(/\/+$/, "");
  // Public path the app is served from, e.g. "/chess/"; "/" (the domain root) by default
  const base = env.BASE_PATH || "/";
  // Page texts, verification codes and the Metrica counter (see seo-plugin.js)
  const seoConfig = await loadSeoConfig(env.ADMIN_API_URL);

  // The release version (package.json, bumped by release-please), shown in the footer
  const { version } = JSON.parse(readFileSync(new URL("./package.json", import.meta.url), "utf8"));

  return {
    base,
    define: { __APP_VERSION__: JSON.stringify(version) },
    plugins: [react(), tailwindcss(), seo(seoConfig, siteUrl)],
    server: {
      host: "0.0.0.0",
      port: 3000,
      strictPort: true,
      hmr: {
        port: 3000,
      },
    },
  };
});
