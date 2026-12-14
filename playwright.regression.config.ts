import { defineConfig, devices } from "@playwright/test";

/**
 * PR regression suite: mocked API against a locally built frontend.
 * No database, no secrets, never touches production. This is the
 * suite that runs on every pull request (see .github/workflows/pr-e2e.yml).
 * The full-stack specs in tests/ run separately against an ephemeral
 * Neon branch when its secrets are configured.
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
  },
  projects: [
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"] },
    },
  ],
  webServer: {
    command: "npm run build && npx vite preview --port 4173 --strictPort",
    url: "http://localhost:4173",
    reuseExistingServer: !process.env.CI,
    timeout: 300000,
  },
});
