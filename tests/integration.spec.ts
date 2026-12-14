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
    // Intercept the submission: this spec runs against production by
    // default, and actually submitting created an anonymous
    // "E2E Test" defect report in the prod DB on every run, with no
    // way to clean it up (anonymous rows have no owner to delete by).
    // Mocking the endpoint still proves the full UI flow and payload.
    let submittedBody: any = null;
    await page.route("**/.netlify/functions/submit-defect", async (route) => {
      submittedBody = route.request().postDataJSON();
      await route.fulfill({
        status: 201,
        contentType: "application/json",
        body: JSON.stringify({ message: "Defect report submitted successfully." }),
      });
    });

    await page.goto("/");
    await waitForReady(page);
    await page.getByRole("button", { name: /BUG/i }).click();
    await expect(page.getByText(/Report Defect/i)).toBeVisible();
    await page.getByPlaceholder(/What happened/i).fill("E2E Test");
    await page.getByRole("button", { name: /SUBMIT REPORT/i }).click();
    // Using a very loose text search for the success message
    await expect(page.getByText(/Report submitted successfully/i)).toBeVisible({ timeout: 20000 });
    expect(submittedBody?.description).toBe("E2E Test");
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
    
    const board = page.locator(".grid.gap-0\\.5");
    await expect(board).toBeVisible({ timeout: 45000 });

    const posLocator = page.locator('[data-testid^="pos-robot-guest-player"]').first();
    const initialPos = await posLocator.getAttribute("data-position");

    const moveButton = page.getByRole("button", { name: "MOVE", exact: true });
    for (let i = 0; i < 7; i++) await moveButton.click();
    await page.getByRole("button", { name: "LOCK PROGRAM", exact: true }).click();
    
    await expect(page.getByText(/TURN: 2/i)).toBeVisible({ timeout: 60000 });
    const posAfterMove = await posLocator.getAttribute("data-position");
    expect(posAfterMove).not.toBe(initialPos);

    await page.reload({ waitUntil: "networkidle" });
    await waitForReady(page);
    
    const posAfterRefresh = await posLocator.getAttribute("data-position");
    expect(posAfterRefresh).toBe(posAfterMove);
    await expect(page.getByText(/TURN: 2/i)).toBeVisible();
  });

  test("Feature: Arcade Save & Resume Flow", async ({ page }) => {
    console.log("Proof: Arcade game can be saved and resumed from main menu");
    await page.goto("/arcade?test=true&gridSize=4&coinsToWin=2&botCount=1", { waitUntil: "networkidle" });
    await waitForReady(page);

    const posLocator = page.locator('[data-testid^="pos-robot-guest-player"]').first();
    const moveButton = page.getByRole("button", { name: "MOVE", exact: true });
    for (let i = 0; i < 7; i++) await moveButton.click();
    await page.getByRole("button", { name: "LOCK PROGRAM", exact: true }).click();
    await expect(page.getByText(/TURN: 2/i)).toBeVisible({ timeout: 60000 });
    const posAfterMove = await posLocator.getAttribute("data-position");

    // Open Modal - using regex for robustness
    await page.getByRole("button", { name: /EXIT TO MENU/i }).click();
    
    // Confirm Save & Exit - using regex and force click
    const saveExitBtn = page.getByRole("button", { name: /Save & Exit/i });
    await expect(saveExitBtn).toBeVisible();
    await saveExitBtn.click({ force: true });
    
    await expect(page).toHaveURL(TARGET_URL + "/");

    // Resume
    await page.getByRole("button", { name: /^ARCADE$/i }).click();
    
    await expect(page.locator(".grid.gap-0\\.5")).toBeVisible({ timeout: 45000 });
    const resumedPos = await posLocator.getAttribute("data-position");
    expect(resumedPos).toBe(posAfterMove);
    await expect(page.getByText(/TURN: 2/i)).toBeVisible();
  });

  test("Feature: Hazard Manual Content", async ({ page }) => {
      await page.goto("/about");
      await waitForReady(page);
      await expect(page.getByText(/Execution opening: Checks its schedule/i)).toBeVisible({ timeout: 15000 });
      await expect(page.getByText(/magnets sweep after each robot's full command sequence/i)).toBeVisible();
      await expect(page.getByText(/pushers → rotators → scramblers resolve globally in that order/i)).toBeVisible();
  });
});
