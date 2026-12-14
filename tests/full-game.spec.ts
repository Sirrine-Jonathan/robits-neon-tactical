import { test, expect } from "@playwright/test";
import { generateTestUsername, generateTestEmail } from "./test-utils";

const TARGET_URL = (process.env.BASE_URL || "https://robits.fun").replace(/\/$/, "");

test.describe("Full Game E2E", () => {
  test.use({ baseURL: TARGET_URL });

  test.beforeEach(async ({ page }) => {
    // Clear storage for a clean guest session
    await page.addInitScript(() => {
        window.localStorage.clear();
        window.sessionStorage.clear();
    });
  });

  async function waitForReady(page) {
    await page.locator('[data-neural-link="ready"]').waitFor({ state: "attached", timeout: 30000 });
  }

  test("Plays a full game to completion where the player wins", async ({ page }) => {
    test.setTimeout(120000); // 2 minutes

    // Start a tiny game: 4x4 grid, 1 coin to win, 1 bot
    await page.goto("/arcade?test=true&gridSize=4&coinsToWin=1&botCount=1", { waitUntil: "networkidle" });
    await waitForReady(page);

    // Verify small grid is rendered (4x4 = 16 tiles)
    const tiles = page.locator(".aspect-square.rounded-sm");
    await expect(tiles).toHaveCount(16, { timeout: 15000 });

    const moveButton = page.getByRole("button", { name: "MOVE", exact: true });
    const leftButton = page.getByRole("button", { name: "LEFT", exact: true });
    const stayButton = page.getByRole("button", { name: "STAY", exact: true });
    
    await expect(moveButton).toBeVisible();

    // 1. Move Forward (to 0,1)
    await moveButton.click();
    // 2. Turn Left (facing EAST)
    await leftButton.click();
    // 3. Move Forward (to 1,1 - collects coin!)
    await moveButton.click();
    
    // Fill the rest with STAY
    for (let i = 0; i < 4; i++) {
        await stayButton.click();
    }

    // Execute
    const executeButton = page.getByRole("button", { name: "LOCK PROGRAM", exact: true });
    await expect(executeButton).toBeEnabled();
    await executeButton.click({ force: true });

    // Wait for the win screen (GUEST_OP is the default guest name)
    const winScreen = page.getByText(/GUEST_OP WINS!/i);
    await expect(winScreen).toBeVisible({ timeout: 60000 });

    // Test the post-game flow (Reboot)
    const rebootButton = page.getByRole("button", { name: /REBOOT/i });
    await expect(rebootButton).toBeVisible();
    await rebootButton.click();

    // Should return to a new game board
    await expect(page.getByText(/PHASE: PROGRAMMING/i)).toBeVisible({ timeout: 15000 });
    await expect(winScreen).not.toBeVisible();
  });

  test("Plays a full game where a bot wins", async ({ page }) => {
    test.setTimeout(120000);

    await page.goto("/arcade?test=true&gridSize=4&coinsToWin=1&botCount=9", { waitUntil: "networkidle" });
    await waitForReady(page);

    const stayButton = page.getByRole("button", { name: "STAY", exact: true });
    const executeButton = page.getByRole("button", { name: "LOCK PROGRAM", exact: true });

    let gameOver = false;
    let attempts = 0;
    while (!gameOver && attempts < 10) {
        // Fill queue with STAY
        for (let i = 0; i < 7; i++) {
            await stayButton.click();
        }
        await executeButton.click({ force: true });
        
        // Check if anyone won (excluding guest)
        const winScreen = page.locator('h2:has-text("WINS!")').filter({ hasText: /^(?!.*GUEST_OP).*WINS!/i });
        try {
            await expect(winScreen).toBeVisible({ timeout: 10000 });
            gameOver = true;
            console.log(`Bot Victory Confirmed.`);
        } catch (e) {
            attempts++;
        }
    }

    expect(gameOver).toBe(true);
    await page.getByRole("button", { name: /REBOOT/i }).click();
    await expect(page.getByText(/PHASE: PROGRAMMING/i)).toBeVisible();
  });
});
