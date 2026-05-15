import { defineConfig, devices } from "@playwright/test";

/**
 * See https://playwright.dev/docs/test-configuration.
 */
export default defineConfig({
  testDir: "./tests",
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
    timeout: 120000,
  } : undefined,
});
