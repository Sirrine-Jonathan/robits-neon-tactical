import { test, expect } from "@playwright/test";

/**
 * Production Site Verification: robits.fun
 * Comprehensive E2E tests to prove every core feature is working.
 */

const TARGET_URL = (process.env.BASE_URL || "https://robits.fun").replace(/\/$/, "");

test.describe("Production Feature Proofs", () => {
  test.use({ baseURL: TARGET_URL });

  test.beforeEach(async ({ page }) => {
    // Clear storage for a clean guest session
    await page.addInitScript(() => {
        window.localStorage.clear();
    });

    page.on("console", (msg) => {
        if (msg.type() === "error") console.error(`BROWSER ERROR: ${msg.text()}`);
    });
  });

  async function waitForReady(page) {
    // Neural link ready signal from App.tsx
    await page.locator('[data-neural-link="ready"]').waitFor({ state: "attached", timeout: 30000 });
  }

  test("Feature: Core Navigation & Initial State", async ({ page }) => {
    console.log("Proof: App loads and shows core navigation");
    await page.goto("/");
    await waitForReady(page);
    
    await expect(page).toHaveTitle(/Robits/i);
    await expect(page.locator('nav button:has-text("ARCADE")')).toBeVisible();
    await expect(page.locator('nav button:has-text("LOGIN")')).toBeVisible();
    await expect(page.getByText(/Tactical Programming Combat/i)).toBeVisible();
  });

  test("Feature: Arcade Mode Rendering & Grid Integrity", async ({ page }) => {
    console.log("Proof: Arcade mode correctly renders 12x12 grid and robots");
    await page.goto("/arcade?botCount=1&test=true");
    await waitForReady(page);
    
    // Verify Grid
    const board = page.locator(".grid.gap-0\\.5");
    await expect(board).toBeVisible({ timeout: 15000 });
    
    const tiles = page.locator(".aspect-square.rounded-sm");
    await expect(tiles).toHaveCount(144);
    
    // Verify Robots
    const robots = page.locator('[data-testid^="robot-"]');
    await expect(robots.first()).toBeVisible();
    
    // Verify UI Panels
    await expect(page.getByText(/PHASE:/i)).toBeVisible();
    await expect(page.getByText(/Field Status/i)).toBeVisible();
  });

  test("Feature: Programming & Turn Execution", async ({ page }) => {
    console.log("Proof: Player can program moves and robots execute them");
    await page.goto("/arcade?botCount=1&test=true");
    await waitForReady(page);

    // Get initial position data from robot
    const playerRobot = page.locator('[data-testid^="robot-"]').first();
    const initialTransform = await playerRobot.evaluate(el => el.style.transform);
    console.log(`Initial Transform: ${initialTransform}`);

    // Add 3 'MOVE_FORWARD' commands
    console.log("Searching for MOVE button...");
    const buttons = page.locator('button');
    const count = await buttons.count();
    console.log(`Found ${count} buttons.`);
    
    // Find button with ArrowUp or MOVE
    const moveButton = page.locator('button').filter({ has: page.locator('svg') }).first();
    await expect(moveButton).toBeVisible();
    await moveButton.click();
    await moveButton.click();
    await moveButton.click();
    console.log("Clicked MOVE button 3 times.");
    
    // Execute
    const executeButton = page.locator('button').filter({ hasText: /EXECUTE/i });
    await expect(executeButton).toBeVisible();
    await executeButton.click({ force: true });
    console.log("Clicked EXECUTE button. Waiting for turn 2...");
    
    // Wait for turn count to increment (signifies turn completion)
    await expect(page.getByText(/TURN: 2/i)).toBeVisible({ timeout: 60000 });
    
    // Verify position/transform changed
    const finalTransform = await playerRobot.evaluate(el => el.style.transform);
    console.log(`Final Transform: ${finalTransform}`);
    expect(finalTransform).not.toBe(initialTransform);
  });

  test("Feature: Hazard Intel & Tooltips", async ({ page }) => {
    console.log("Proof: Player can view hazard intelligence and tile tooltips");
    await page.goto("/arcade?botCount=1&test=true");
    await waitForReady(page);

    // Click a tile to show tooltip
    const firstTile = page.locator(".aspect-square.rounded-sm").first();
    await firstTile.click();
    
    // Tooltip should appear
    const tooltip = page.locator('.absolute.z-50.bg-slate-900\\/95');
    await expect(tooltip).toBeVisible();
  });

  test("Feature: Multiplayer Lobby Accessibility", async ({ page }) => {
    console.log("Proof: Guest users are redirected to login when accessing lobby");
    await page.goto("/lobby");
    await expect(page).toHaveURL(/.*login/);
    await expect(page.getByText(/Login/i).or(page.getByText(/Authentication/i))).toBeVisible();
  });

  test("Feature: About Page Documentation", async ({ page }) => {
    console.log("Proof: About page contains gameplay manual");
    await page.goto("/about");
    await waitForReady(page);
    await expect(page.getByText(/OBJECTIVE/i)).toBeVisible();
    await expect(page.getByText(/PROGRAMMING/i)).toBeVisible();
  });

  test("Feature: Mobile Responsive Check", async ({ page }) => {
    console.log("Proof: Site remains functional on small screens");
    await page.setViewportSize({ width: 375, height: 667 });
    await page.goto("/");
    await waitForReady(page);
    await expect(page.locator('nav button:has-text("ARCADE")')).toBeVisible();
  });
});
