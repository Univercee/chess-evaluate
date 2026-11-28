import { defineConfig } from 'vitest/config';

// API tests (npm test): the app is built in-process and called with app.inject(), no port or network
export default defineConfig({
  test: {
    environment: 'node',
    include: ['test/**/*.test.ts'],
  },
});
