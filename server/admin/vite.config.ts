import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { fileURLToPath } from 'node:url';

// The admin panel: built into server/dist-admin and served by the server (src/app.ts).
// In development (npm run dev:admin) the API is proxied to the server on port 8080.
export default defineConfig({
  root: fileURLToPath(new URL('.', import.meta.url)),
  plugins: [react(), tailwindcss()],
  build: { outDir: fileURLToPath(new URL('../dist-admin', import.meta.url)), emptyOutDir: true },
  server: { port: 5174, proxy: { '/api': 'http://localhost:8080' } },
});
