import { defineConfig, devices } from "@playwright/test";

/**
 * See https://playwright.dev/docs/test-configuration.
 */
// Safety: in CI the full-stack suite must run against an ephemeral
// environment, never production. (Some specs historically defaulted
// to https://robits.fun and polluted the prod DB with test users.)
if (
  process.env.CI &&
  process.env.BASE_URL?.includes("robits.fun") &&
  process.env.ALLOW_PROD_E2E !== "1"
) {
  throw new Error(
    "Refusing to run E2E against production (robits.fun) in CI. " +
      "Point BASE_URL at a local/ephemeral instance, or set ALLOW_PROD_E2E=1 for a deliberate production check."
  );
}

export default defineConfig({
  testDir: "./tests",
  // Sweeps E2E-marked defect reports after the run when a cleanup
  // token is provided (see tests/global-teardown.ts).
  globalTeardown: "./tests/global-teardown.ts",
  // Mocked-API regression specs have their own config
  // (playwright.regression.config.ts) and run on every PR.
  testIgnore: "**/regression/**",
  /* 
     Base URL handling:
     1. Use BASE_URL environment variable if provided (e.g., from CI for staging/prod)
     2. Otherwise, use localhost:8888 as default for local development.
  */
  use: {
    baseURL: process.env.BASE_URL || "http://localhost:8888",
    trace: "on-first-retry",
    video: "on",
    screenshot: "on",
  },
  reporter: [
    [
      "html",
      {
        open: process.env.CI ? "never" : "always",
      },
    ],
    ["list", { printSteps: true }],
  ],
  timeout: 90000,
  expect: {
    timeout: 10000,
  },
  fullyParallel: false,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  workers: 1,

  projects: [
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"] },
    },
  ],

  /* 
     Conditionally start local web server only if we are targeting localhost.
     This allows running tests against live sites without starting a local server.
  */
  webServer: !process.env.BASE_URL ? {
    command: "npm run run",
    url: "http://localhost:8888",
    reuseExistingServer: true,
    stdout: "pipe",
    stderr: "pipe",
    timeout: 300000,
  } : undefined,
});
