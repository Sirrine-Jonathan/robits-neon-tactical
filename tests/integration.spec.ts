import { test, expect } from "@playwright/test";

/**
 * Integration Proofs: robits.fun
 */

const TARGET_URL = (process.env.BASE_URL || "https://robits.fun").replace(/\/$/, "");

test.describe("Production Integration Proofs", () => {
  test.use({ baseURL: TARGET_URL });

  async function waitForReady(page) {
    const locator = page.locator('[data-neural-link="ready"]');
    await locator.waitFor({ state: "attached", timeout: 45000 });
  }

  test("Feature: Defect Reporting Flow", async ({ page }) => {
    await page.goto("/");
    await waitForReady(page);
    await page.getByRole("button", { name: /BUG/i }).click();
    await expect(page.getByText(/Report Defect/i)).toBeVisible();
    await page.getByPlaceholder(/What happened/i).fill("E2E Test");
    await page.getByRole("button", { name: /SUBMIT REPORT/i }).click();
    await expect(page.getByText(/Report submitted successfully/i)).toBeVisible({ timeout: 15000 });
  });

  test("Feature: User Profile Protection", async ({ page }) => {
    await page.goto("/profile");
    await expect(page).toHaveURL(/.*login.*/);
    await expect(page.getByText(/Log in/i).first()).toBeVisible();
  });

  test("Feature: Arcade State Persistence", async ({ page }) => {
    console.log("Proof: Arcade game state survives a browser refresh");
    await page.goto("/arcade?test=true&gridSize=4&coinsToWin=1&botCount=1", { waitUntil: "networkidle" });
    await waitForReady(page);
    
    // Wait for board
    const board = page.locator(".grid.gap-0\\.5");
    await expect(board).toBeVisible({ timeout: 45000 });

    // Get initial position data
    const posLocator = page.locator('[data-testid^="pos-robot-guest-player"]').first();
    const initialPos = await posLocator.getAttribute("data-position");
    console.log(`Initial Position: ${initialPos}`);

    // Program and EXECUTE a turn to change position
    const moveButton = page.getByRole("button", { name: "MOVE", exact: true });
    for (let i = 0; i < 7; i++) await moveButton.click();
    await page.getByRole("button", { name: "EXECUTE", exact: true }).click();
    
    // Wait for turn 2
    await expect(page.getByText(/TURN: 2/i)).toBeVisible({ timeout: 60000 });
    const posAfterMove = await posLocator.getAttribute("data-position");
    console.log(`Position after move: ${posAfterMove}`);
    expect(posAfterMove).not.toBe(initialPos);

    // Refresh page
    await page.reload({ waitUntil: "networkidle" });
    await waitForReady(page);
    
    // Verify robot is STILL at the new position
    const posAfterRefresh = await posLocator.getAttribute("data-position");
    console.log(`Position after refresh: ${posAfterRefresh}`);
    expect(posAfterRefresh).toBe(posAfterMove);
    await expect(page.getByText(/TURN: 2/i)).toBeVisible();
    console.log("Arcade board state successfully persisted.");
  });

  test("Feature: Hazard Manual Content", async ({ page }) => {
      await page.goto("/about");
      await waitForReady(page);
      await expect(page.getByText(/Standard Conveyor/i)).toBeVisible({ timeout: 15000 });
      await expect(page.getByText(/moves a robot 1 tile/i)).toBeVisible();
  });
});
