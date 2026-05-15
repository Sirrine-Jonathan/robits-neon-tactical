import { test, expect } from "@playwright/test";

/**
 * Production Site Verification
 * Tests core features on the live site.
 */

const TARGET_URL = (process.env.BASE_URL || "https://robits.fun").replace(/\/$/, "");

test.describe("Production Site Verification", () => {
  test.use({ baseURL: TARGET_URL });

  test.beforeEach(async ({ page }) => {
    // Clear storage
    await page.addInitScript(() => {
        window.localStorage.clear();
    });

    page.on("console", (msg) => {
      console.log(`Browser [${msg.type()}]: ${msg.text()}`);
    });
    
    page.on("pageerror", (err) => {
      console.error(`CRITICAL BROWSER ERROR: ${err.message}`);
      console.error(`STACK: ${err.stack}`);
    });
  });

  async function waitForReady(page) {
    await page.locator('[data-neural-link="ready"]').waitFor({ state: "attached", timeout: 30000 });
  }

  test("Arcade mode initialization check", async ({ page }) => {
    console.log(`Testing Arcade Mode at ${TARGET_URL}/arcade`);
    await page.goto("/arcade?botCount=1&test=true", { waitUntil: "networkidle" });
    
    // Log the page content if it's stuck
    try {
        await waitForReady(page);
        console.log("App ready. Checking for board...");
        await expect(page.locator(".grid.gap-0\\.5")).toBeVisible({ timeout: 15000 });
        console.log("Board found!");
    } catch (e) {
        console.error("Wait for ready failed or board not found.");
        const html = await page.content();
        console.log("HTML Sample:", html.substring(0, 1000));
        throw e;
    }
  });
});
