import { defineConfig, devices } from "@playwright/test";

/**
 * Regression suite: MSW-mocked API against a locally built frontend.
 * No database, no secrets, never touches production.
 *
 * Run it with:  npm run test:e2e:regression
 * (first time only: npx playwright install chromium)
 *
 * This suite is run locally/manually, not in CI: GitHub Actions
 * workflows were removed 2026-12-26 (runs were billing-blocked and
 * not running). The full-stack specs in tests/ are a separate suite
 * against a real backend.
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
    // Dummy analytics provider/key so the consent banner can render
    // in its spec: nothing is sent before consent, mockApi seeds
    // consent=denied by default, and the key is not a real project.
    // Dummy GTM/AdSense ids likewise, so the portal spec can prove
    // /play loads neither even when both are configured; mockApi
    // intercepts those hosts so no spec reaches Google/PostHog.
    command:
      "VITE_ROLLOUT_STAGE=3 VITE_ANALYTICS_PROVIDER=posthog VITE_POSTHOG_KEY=e2e-dummy-key VITE_GTM_ID=GTM-E2EDUMMY VITE_ADS_ENABLED=true VITE_ADS_PUBLISHER_ID=0000000000000000 npm run build && npx vite preview --port 4173 --strictPort",
    url: "http://localhost:4173",
    reuseExistingServer: !process.env.CI,
    timeout: 300000,
  },
});
