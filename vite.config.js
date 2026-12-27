import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import basicSsl from "@vitejs/plugin-basic-ssl";
import { loadSeoConfig, seo } from "./seo-plugin.js";

export default defineConfig(async ({ mode }) => {
  // Reads .env, .env.local, .env.[mode] (keys listed in .env.example) plus process environment
  // variables, which take precedence. Empty prefix: config-only, nothing is exposed to client code.
  const env = loadEnv(mode, process.cwd(), "");
  const siteUrl = (env.SITE_URL || "").replace(/\/+$/, "");
  // Public path the app is served from, e.g. "/chess/"; "/" (the domain root) by default
  const base = env.BASE_PATH || "/";
  // Page texts and verification codes (seo.defaults.json) and the Metrica counter (see seo-plugin.js)
  const seoConfig = loadSeoConfig(env.METRIKA_COUNTER);

  // The release version (package.json, bumped by release-please), shown in the footer
  const { version } = JSON.parse(readFileSync(new URL("./package.json", import.meta.url), "utf8"));

  // A local build for a video (brand/impact-preview.mjs) can put another game on the home page:
  // SHOWCASE_GAME=path/to/game.json (written by scripts/showcase-review.mjs --out). Never set for deploys
  const showcaseGame = process.env.SHOWCASE_GAME ? resolve(process.env.SHOWCASE_GAME) : null;
  const swapShowcase = {
    name: "showcase-game",
    enforce: "pre",
    resolveId(source, importer) {
      if (showcaseGame && source === "./showcaseGame.json" && importer?.replace(/\\/g, "/").endsWith("src/landing/showcase.ts")) return showcaseGame;
    },
  };

  return {
    base,
    define: { __APP_VERSION__: JSON.stringify(version) },
    // `npm run dev:https` (mode "https"): a self-signed certificate, for phones on the local network.
    // Safari on iOS runs WebAssembly many times slower on a page served over plain http, so the
    // review crawls there (~11k nodes/s instead of hundreds of thousands)
    plugins: [swapShowcase, react(), tailwindcss(), seo(seoConfig, siteUrl), ...(mode === "https" ? [basicSsl()] : [])],
    server: {
      host: "0.0.0.0",
      port: 3000,
      strictPort: true,
      hmr: {
        port: 3000,
      },
      // The review server (chess-evaluate-backend, `npm run dev` there), as nginx passes it in production.
      // changeOrigin: a remote REVIEW_API over https is reached under its own host name, not localhost
      proxy: {
        [`${base}api/`]: { target: env.REVIEW_API || "http://127.0.0.1:4100", changeOrigin: true, rewrite: (path) => path.slice(base.length - 1) },
      },
    },
  };
});
