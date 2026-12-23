import { test, expect } from "@playwright/test";

test.describe("Hazard Integrity (Scenario-Based)", () => {
  const setupScenario = async (page: any, name: string) => {
    await page.goto(`/arcade?scenario=${name}&test=true`);
    // Wait for neural link initialization to complete
    await page.waitForSelector('[data-neural-link="ready"]', {
      timeout: 20000,
    });
    // Now ensure the specific board content is visible
    await expect(page.getByText("Tactical Planning: Turn 1")).toBeVisible({
      timeout: 15000,
    });
  };

  test("should execute conveyor chain slide correctly", async ({ page }) => {
    await setupScenario(page, "conveyor-chain");

    await page.getByRole("button", { name: "MOVE" }).click();
    for (let i = 0; i < 6; i++)
      await page.getByRole("button", { name: "STAY" }).click();
    await page.getByRole("button", { name: "LOCK PROGRAM" }).click();

    await expect(page.getByText("Tactical Planning: Turn 2")).toBeVisible({
      timeout: 60000,
    });
    await expect(
      page.locator('[data-testid="pos-robot-guest-player"]')
    ).toHaveAttribute("data-position", "[1,4]");
  });

  test("should execute oil slick slide correctly", async ({ page }) => {
    await setupScenario(page, "oil-slick");

    await page.getByRole("button", { name: "MOVE" }).click();
    for (let i = 0; i < 6; i++)
      await page.getByRole("button", { name: "STAY" }).click();
    await page.getByRole("button", { name: "LOCK PROGRAM" }).click();

    await expect(page.getByText("Tactical Planning: Turn 2")).toBeVisible({
      timeout: 60000,
    });
    await expect(
      page.locator('[data-testid="pos-robot-guest-player"]')
    ).toHaveAttribute("data-position", "[2,0]");
  });

  test("should execute warp teleport correctly", async ({ page }) => {
    await setupScenario(page, "warp-jump");

    await page.getByRole("button", { name: "MOVE" }).click();
    for (let i = 0; i < 6; i++)
      await page.getByRole("button", { name: "STAY" }).click();
    await page.getByRole("button", { name: "LOCK PROGRAM" }).click();

    await expect(page.getByText("Tactical Planning: Turn 2")).toBeVisible({
      timeout: 60000,
    });
    await expect(
      page.locator('[data-testid="pos-robot-guest-player"]')
    ).toHaveAttribute("data-position", "[10,10]");
  });

  test("should execute lightning shock command skip correctly", async ({
    page,
  }) => {
    await setupScenario(page, "system-shock");

    // Sequence:
    // 1. MOVE -> Lands on lightning at (0,1). Sets skip flag. (Test boards do not reroll.)
    // 2. MOVE -> Should be SKIPPED due to flag. Robot stays at (0,1). Flag cleared.
    // 3. MOVE -> Should EXECUTE. Robot moves to (0,2).
    await page.getByRole("button", { name: "MOVE" }).click();
    await page.getByRole("button", { name: "MOVE" }).click();
    await page.getByRole("button", { name: "MOVE" }).click();

    for (let i = 0; i < 4; i++)
      await page.getByRole("button", { name: "STAY" }).click();

    await page.getByRole("button", { name: "LOCK PROGRAM" }).click();

    await expect(page.getByText("Tactical Planning: Turn 2")).toBeVisible({
      timeout: 60000,
    });

    // Expectation: (0,0) -> (0,1) [Shock] -> (0,1) [Skipped] -> (0,2) [Moved]
    await expect(
      page.locator('[data-testid="pos-robot-guest-player"]')
    ).toHaveAttribute("data-position", "[0,2]");
  });

  test("should execute immediate magnet pull correctly", async ({ page }) => {
    await setupScenario(page, "magnet-pull");

    for (let i = 0; i < 7; i++)
      await page.getByRole("button", { name: "STAY" }).click();
    await page.getByRole("button", { name: "LOCK PROGRAM" }).click();

    await expect(page.getByText("Tactical Planning: Turn 2")).toBeVisible({
      timeout: 60000,
    });
    await expect(
      page.locator('[data-testid="pos-robot-guest-player"]')
    ).toHaveAttribute("data-position", "[5,6]");
  });

  test("should combine movement across standard conveyor chains", async ({
    page,
  }) => {
    await setupScenario(page, "conveyor-chain-combine");

    await page.getByRole("button", { name: "MOVE" }).click();
    for (let i = 0; i < 6; i++)
      await page.getByRole("button", { name: "STAY" }).click();
    await page.getByRole("button", { name: "LOCK PROGRAM" }).click();

    await expect(page.getByText("Tactical Planning: Turn 2")).toBeVisible({
      timeout: 60000,
    });
    await expect(
      page.locator('[data-testid="pos-robot-guest-player"]')
    ).toHaveAttribute("data-position", "[3,0]");
  });
});
