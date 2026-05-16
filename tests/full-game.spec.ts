import { test, expect } from "@playwright/test";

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
    // Player starts at (0,0) facing SOUTH.
    // Small test board puts coins at (1,1) and (2,2).
    await page.goto("/arcade?test=true&gridSize=4&coinsToWin=1&botCount=1", { waitUntil: "networkidle" });
    await waitForReady(page);

    // Verify small grid is rendered (4x4 = 16 tiles)
    const tiles = page.locator(".aspect-square.rounded-sm");
    await expect(tiles).toHaveCount(16, { timeout: 15000 });

    // Player needs to move to (1,1) to collect the first coin.
    // Facing SOUTH (0,1). Needs to TURN LEFT, then MOVE FORWARD to (1,1).
    const moveButton = page.getByRole("button", { name: "MOVE", exact: true });
    const leftButton = page.getByRole("button", { name: "LEFT", exact: true });
    const stayButton = page.getByRole("button", { name: "STAY", exact: true });
    
    await expect(moveButton).toBeVisible();
    await expect(leftButton).toBeVisible();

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
    const executeButton = page.getByRole("button", { name: "EXECUTE", exact: true });
    await expect(executeButton).toBeEnabled();
    await executeButton.click({ force: true });

    // Wait for the win screen
    const winScreen = page.getByText(/GUEST_OP WINS!/i);
    await expect(winScreen).toBeVisible({ timeout: 60000 });

    // Test the post-game flow (Reboot)
    const rebootButton = page.getByRole("button", { name: /REBOOT/i });
    await expect(rebootButton).toBeVisible();
    await rebootButton.click();

    // Should return to a new game board (programming phase)
    await expect(page.getByText(/PHASE: PROGRAMMING/i)).toBeVisible({ timeout: 15000 });
    // And win screen should be gone
    await expect(winScreen).not.toBeVisible();
  });

  test("Plays a full game where a bot wins", async ({ page }) => {
    test.setTimeout(120000);

    // Small board, 1 coin to win.
    // We'll just STAY until a bot happens to pick up a coin.
    await page.goto("/arcade?test=true&gridSize=4&coinsToWin=1&botCount=9", { waitUntil: "networkidle" });
    await waitForReady(page);

    const stayButton = page.getByRole("button", { name: "STAY", exact: true });
    const executeButton = page.getByRole("button", { name: "EXECUTE", exact: true });

    let gameOver = false;
    let attempts = 0;
    while (!gameOver && attempts < 10) {
        // Fill queue with STAY
        for (let i = 0; i < 7; i++) {
            await stayButton.click();
        }
        await executeButton.click({ force: true });
        
        // Check if anyone won
        const winScreen = page.locator('h2:has-text("WINS!")');
        try {
            await expect(winScreen).toBeVisible({ timeout: 10000 });
            gameOver = true;
            const winText = await winScreen.innerText();
            console.log(`Game Over: ${winText}`);
            expect(winText).toMatch(/WINS!/i);
            expect(winText).not.toContain("GUEST_OP");
        } catch (e) {
            attempts++;
        }
    }

    expect(gameOver).toBe(true);
    
    // Return to menu
    await page.getByRole("button", { name: /REBOOT/i }).click();
    await expect(page.getByText(/PHASE: PROGRAMMING/i)).toBeVisible();
  });
});
