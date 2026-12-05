import { defineConfig } from '@playwright/test';

// End-to-end tests run against the REAL stack: `docker compose up -d` + `npm run seed` in the backend folder.
// They use the built app (vite preview), which is smaller and lighter than the dev server.
//   npm run e2e
// Uses the Chrome you already have installed, so there is nothing extra to download.
export default defineConfig({
  testDir: './e2e',
  timeout: 45_000,
  expect: { timeout: 10_000 },
  fullyParallel: false,
  workers: 1, // one browser at a time: kind to a low-memory machine, and the tests share seeded data
  retries: 0,
  reporter: [['list']],
  use: {
    baseURL: 'http://localhost:4173',
    channel: 'chrome',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  webServer: {
    command: 'npm run build && npx vite preview --port 4173 --strictPort',
    url: 'http://localhost:4173',
    reuseExistingServer: true,
    timeout: 240_000,
  },
});
