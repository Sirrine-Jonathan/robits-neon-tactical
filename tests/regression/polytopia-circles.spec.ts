import { test, expect } from "@playwright/test";
import { mockApi, makeState } from "./mock-api";

/**
 * Polytopia-style layout: active program strip at the top, board
 * in the middle, four circle buttons at the bottom (Settings,
 * Players, Program, Cards) each opening its own panel.
 */
test.describe("polytopia circle buttons", () => {
  test("desktop: program on top, circles in order, each panel separate", async ({ page }) => {
    await page.setViewportSize({ width: 1400, height: 900 });
    await mockApi(page, makeState());
    await page.goto("/arcade?test=true&gridSize=12&coinsToWin=10&botCount=3&cardHandSize=3&forceNew=true");
    await expect(page.getByTestId("game-grid")).toBeVisible({ timeout: 15000 });
    await page.waitForTimeout(800);

    const order = await page.getByTestId("circle-bar").locator("button").evaluateAll((els) =>
      els.map((el) => el.getAttribute("data-testid"))
    );
    expect(order).toEqual(["circle-settings", "circle-players", "circle-program", "circle-cards"]);

    // Queue two moves so the top strip shows the active program.
    await page.getByRole("button", { name: "FORWARD", exact: true }).click();
    await page.getByRole("button", { name: "RIGHT", exact: true }).click();
    await expect(page.getByTestId("active-program").getByRole("button", { name: /Forward, click to remove/ })).toBeVisible();
    await page.screenshot({ path: "test-results/polytopia-circles-desktop-program.png" });

    await page.getByTestId("circle-cards").click();
    await expect(page.getByTestId("arena-panel-cards")).toBeVisible();
    await expect(page.getByTestId("arena-panel-program")).toBeHidden();
    await page.screenshot({ path: "test-results/polytopia-circles-desktop-cards.png" });

    await page.getByTestId("circle-players").click();
    await expect(page.getByTestId("arena-panel-players")).toBeVisible();
    await page.screenshot({ path: "test-results/polytopia-circles-desktop-players.png" });

    await page.getByTestId("circle-settings").click();
    await expect(page.getByTestId("arena-panel-settings")).toBeVisible();
    await page.screenshot({ path: "test-results/polytopia-circles-desktop-settings.png" });

    // Close everything: board alone between strip and circles.
    await page.getByTestId("circle-settings").click();
    await expect(page.getByTestId("arena-panel-settings")).toBeHidden();
    await page.screenshot({ path: "test-results/polytopia-circles-desktop-board.png" });
  });

  test("mobile: fullscreen space, program top, circles bottom", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await mockApi(page, makeState());
    await page.goto("/arcade?test=true&gridSize=12&coinsToWin=10&botCount=3&cardHandSize=3&forceNew=true");
    await expect(page.getByTestId("game-grid")).toBeVisible({ timeout: 15000 });
    await page.waitForTimeout(800);
    await page.getByRole("button", { name: "FORWARD", exact: true }).click();
    await page.screenshot({ path: "test-results/polytopia-circles-mobile-program.png" });
    await page.getByTestId("circle-program").click();
    await expect(page.getByTestId("arena-panel-program")).toBeHidden();
    await page.screenshot({ path: "test-results/polytopia-circles-mobile-board.png" });
    await page.getByTestId("circle-cards").click();
    await expect(page.getByTestId("arena-panel-cards")).toBeVisible();
    await page.screenshot({ path: "test-results/polytopia-circles-mobile-cards.png" });
  });
});
