import { defineConfig, devices } from '@playwright/test';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ADMIN, ADMIN_PASSWORD_HASH, ADMIN_PORT, ADMIN_USER, SITE, SITE_PORT } from './e2e/fixtures';

const CI = !!process.env.CI;

/**
 * E2E tests (npm run test:e2e): the built site served like nginx serves it, and the admin server
 * with its panel, both on their own ports. Pasted PGN/FEN only: no Chess.com/Lichess requests.
 * Run `npx playwright install chromium` once before the first run.
 */
export default defineConfig({
  testDir: 'e2e',
  timeout: 60_000,
  expect: { timeout: 10_000 },
  retries: CI ? 1 : 0,
  // Stockfish runs in every page: keep it to two at a time
  workers: 2,
  reporter: CI ? [['github'], ['html', { open: 'never' }]] : [['list']],
  use: { baseURL: SITE, trace: 'retain-on-failure' },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: [
    {
      // The build doesn't read the local .env's admin server; a real environment variable wins
      command: `npm run build && node e2e/static-server.mjs dist ${SITE_PORT}`,
      url: `${SITE}/`,
      env: { ADMIN_API_URL: '', SITE_URL: 'https://chess.example.test' },
      timeout: 180_000,
      reuseExistingServer: !CI,
    },
    {
      command: 'npm --prefix server run build && node server/dist/index.js',
      url: `${ADMIN}/health`,
      env: {
        PORT: String(ADMIN_PORT),
        DATA_DIR: join(tmpdir(), `chess-admin-e2e-${process.pid}`),
        ADMIN_USER,
        ADMIN_PASSWORD_HASH,
        SITE_URL: 'https://chess.example.test',
        COOKIE_SECURE: 'false',
      },
      timeout: 180_000,
      reuseExistingServer: !CI,
    },
  ],
});
