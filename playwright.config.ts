import { defineConfig, devices } from '@playwright/test';
import { SITE, SITE_PORT } from './e2e/fixtures';

const CI = !!process.env.CI;

/**
 * E2E tests (npm run test:e2e): the built site served like nginx serves it, on its own port. Pasted PGN/FEN only: no Chess.com/Lichess requests.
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
  webServer: {
    // No Metrica counter, whatever the local .env says (a real environment variable wins)
    command: `npm run build && node e2e/static-server.mjs dist ${SITE_PORT}`,
    url: `${SITE}/`,
    env: { METRIKA_COUNTER: '', SITE_URL: 'https://chess.example.test' },
    timeout: 180_000,
    reuseExistingServer: !CI,
  },
});
