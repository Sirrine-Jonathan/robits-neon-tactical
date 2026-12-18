import { defineConfig, devices } from "@playwright/test";

/**
 * Regression suite: MSW-mocked API against a locally built frontend.
 * No database, no secrets, never touches production.
 *
 * Run it with:  npm run test:e2e:regression
 * (first time only: npx playwright install chromium)
 *
 * This suite is run locally/manually, not in CI: the GitHub App used
 * for pushes lacks workflows permission, and that was judged not
 * worth pursuing (2026-12-14). The full-stack specs in tests/ are a
 * separate suite against a real backend.
 */
export default defineConfig({
  testDir: "./tests/regression",
  timeout: 60000,
  expect: { timeout: 15000 },
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  workers: process.env.CI ? 2 : undefined,
  reporter: process.env.CI
    ? [["list"], ["html", { open: "never" }]]
    : [["list"]],
  use: {
    baseURL: "http://localhost:4173",
    trace: "on-first-retry",
    screenshot: "only-on-failure",
    video: "retain-on-failure",
    serviceWorkers: "block",
  },
  projects: [
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"] },
    },
  ],
  webServer: {
    // Stage 3 so lobby/multiplayer/unlock specs exercise the open
    // surfaces; production stays stage 0 via Netlify env contexts.
    command: "VITE_ROLLOUT_STAGE=3 npm run build && npx vite preview --port 4173 --strictPort",
    url: "http://localhost:4173",
    reuseExistingServer: !process.env.CI,
    timeout: 300000,
  },
});
