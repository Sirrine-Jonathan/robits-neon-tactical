import { test, expect } from "@playwright/test";

test.describe("Mechanics V2 Verification", () => {
  const setupScenario = async (page: any, name: string) => {
    await page.goto(`/arcade?scenario=${name}&test=true`);
    await page.waitForSelector('[data-neural-link="ready"]', {
      timeout: 20000,
    });
    await expect(page.getByText("Tactical Planning: Turn 1")).toBeVisible({
      timeout: 15000,
    });
  };

  test("should verify magnet execution timing after a robot sequence", async ({ page }) => {
    await setupScenario(page, "magnet-sequence");

    // Verify Start Position
    await expect(page.locator('[data-testid="pos-robot-guest-player"]')).toHaveAttribute("data-position", "[5,5]");

    await page.getByRole("button", { name: "MOVE" }).click();
    
    // Fill rest to 7
    for (let i = 0; i < 6; i++) {
        await page.getByRole("button", { name: "STAY" }).click();
    }

    const executeBtn = page.getByRole("button", { name: "LOCK PROGRAM" });
    await expect(executeBtn).toBeEnabled();
    await executeBtn.click();

    await expect(page.getByText("Tactical Planning: Turn 2")).toBeVisible({
      timeout: 60000,
    });
    
    // Expect 5,7
    await expect(
      page.locator('[data-testid="pos-robot-guest-player"]')
    ).toHaveAttribute("data-position", "[5,7]");
  });

  test("should verify spawner immediate collection and reset", async ({ page }) => {
    await setupScenario(page, "spawner-check");

    // Verify Start Position
    await expect(page.locator('[data-testid="pos-robot-guest-player"]')).toHaveAttribute("data-position", "[0,0]");

    // Move onto spawner (0,1)
    await page.getByRole("button", { name: "MOVE" }).click();
    // Fill rest
    for (let i = 0; i < 6; i++) {
        await page.getByRole("button", { name: "STAY" }).click();
    }

    await page.getByRole("button", { name: "LOCK PROGRAM" }).click();
    
    await expect(page.getByText("Tactical Planning: Turn 2")).toBeVisible({
        timeout: 60000,
    });

    // Robot should be at 0,1
    await expect(
        page.locator('[data-testid="pos-robot-guest-player"]')
    ).toHaveAttribute("data-position", "[0,1]");

    // The spawner pauses until the robot leaves its tile.
    await expect(
      page.locator('[aria-label^="Waiting for this tile to clear"]')
    ).toHaveAttribute(
      "aria-label",
      "Waiting for this tile to clear. The spawn interval restarts after it becomes empty."
    );

    // Move OFF (South to 0,2)
    await page.getByRole("button", { name: "MOVE" }).click(); 
    for (let i = 0; i < 6; i++) {
        await page.getByRole("button", { name: "STAY" }).click();
    }
    
    await page.getByRole("button", { name: "LOCK PROGRAM" }).click();

    await expect(page.getByText("Tactical Planning: Turn 3")).toBeVisible();

    await expect(
      page.locator('[aria-label*="Next coin is scheduled at execution opening for turn 4"]')
    ).toHaveAttribute(
      "aria-label",
      /Next coin is scheduled at execution opening for turn 4 \(next execution\)\. A robot occupying this tile when the coin is due collects it automatically\./
    );
  });
});
