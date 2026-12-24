import { test, expect } from "@playwright/test";
import { mockApi, makeState } from "./mock-api";

/** Experiment: Polytopia-style edge UI. Board owns the viewport;
 *  panel/intel/log live in a right-edge overlay drawer. */
test("desktop board full width, panel drawer overlays", async ({ page }) => {
  await page.setViewportSize({ width: 1400, height: 900 });
  await mockApi(page, makeState());
  await page.goto("/arcade?test=true&gridSize=12&coinsToWin=10&botCount=3&cardHandSize=3&forceNew=true");
  await expect(page.getByTestId("arena-topbar")).toBeVisible({ timeout: 15000 });
  await expect(page.getByTestId("arena-sidebar")).toBeHidden();
  await page.waitForTimeout(900);
  await page.screenshot({ path: "test-results/polytopia-desktop.png" });
  await page.getByRole("button", { name: "Open game panel" }).click();
  await expect(page.getByTestId("arena-sidebar")).toBeVisible();
  await expect(page.getByRole("button", { name: /EXIT TO MENU/i })).toBeVisible();
  await page.screenshot({ path: "test-results/polytopia-desktop-panel.png" });
  await page.getByRole("button", { name: "Close game panel" }).click();
  await expect(page.getByTestId("arena-sidebar")).toBeHidden();
});

test("mobile board dominant, players overlay", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await mockApi(page, makeState());
  await page.goto("/arcade?test=true&gridSize=12&coinsToWin=10&botCount=3&cardHandSize=3&forceNew=true");
  await expect(page.getByTestId("arena-header")).toBeVisible({ timeout: 15000 });
  await page.waitForTimeout(900);
  await page.screenshot({ path: "test-results/polytopia-mobile.png" });
  await page.getByRole("button", { name: /Players: expand/ }).click();
  await expect(page.getByTestId("score-display")).toBeVisible();
  await page.screenshot({ path: "test-results/polytopia-mobile-players.png" });
});
