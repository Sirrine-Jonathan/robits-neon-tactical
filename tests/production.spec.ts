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
        window.sessionStorage.clear();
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

    // Add 7 'MOVE' commands
    const moveButton = page.getByRole("button", { name: "MOVE", exact: true }); 
    await expect(moveButton).toBeVisible();
    for (let i = 0; i < 7; i++) {
        await moveButton.click();
    }
    console.log("Clicked MOVE button 7 times.");
    
    // Execute
    const executeButton = page.getByRole("button", { name: "LOCK PROGRAM", exact: true });
    await expect(executeButton).toBeEnabled();
    await executeButton.click();
    console.log("Clicked EXECUTE button. Waiting for turn resolution...");
    
    // Explicitly wait for the turn counter to increment to 2.
    await expect(page.getByText(/TURN: 2/i)).toBeVisible({ timeout: 90000 });
    
    // Wait an additional moment for any final CSS transition to settle
    await page.waitForTimeout(1000);
    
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
    // Check for the specific heading on the login page
    await expect(page.getByText(/Log in to play multiplayer/i)).toBeVisible({ timeout: 15000 });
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
    
    // Start arcade and check layout
    await page.locator('nav button:has-text("ARCADE")').click();
    await expect(page.locator(".grid.gap-0\\.5")).toBeVisible({ timeout: 20000 });
    
    // Check if programming panel execute button is visible
    await expect(page.getByRole("button", { name: /LOCK PROGRAM/i })).toBeVisible();
  });

  test("Feature: Sidebar Scrolling Proof", async ({ page }) => {
    console.log("Proof: Sidebar and accordions handle long content with scrolling");
    // Start a game with max bots to fill Field Status
    await page.goto("/arcade?botCount=9&gridSize=12&test=true");
    await waitForReady(page);

    // Check Log Accordion
    const logSection = page.locator('div:has-text("Signal History")');
    await expect(logSection.first()).toBeVisible();
    
    // Target the specific scrollable content div inside the accordion
    const logScrollable = page.locator('.border-t.border-slate-800\\/50.overflow-y-auto').filter({ has: logSection }).first();
    await expect(logScrollable).toBeVisible();
    const logOverflow = await logScrollable.evaluate(el => window.getComputedStyle(el).overflowY);
    expect(logOverflow).toBe('auto');

    // Check Field Status
    const fieldPos = page.locator('[data-testid^="pos-bot-8"]').first();
    await expect(fieldPos).toBeVisible();
    
    const fieldScrollable = page.locator('.border-t.border-slate-800\\/50.overflow-y-auto').filter({ has: fieldPos }).first();
    await expect(fieldScrollable).toBeVisible();
    const fieldOverflow = await fieldScrollable.evaluate(el => window.getComputedStyle(el).overflowY);
    expect(fieldOverflow).toBe('auto');

    console.log("Sidebar scrolling verified.");
  });
});
