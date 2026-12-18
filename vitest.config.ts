import { defineConfig } from 'vitest/config';

// Unit tests (npm test). Separate from vite.config.js, which loads the SEO config and builds the
// site; tests need neither. E2E tests (e2e/) run with Playwright instead.
export default defineConfig({
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts', '*.test.js', 'scripts/*.test.js'],
  },
});
