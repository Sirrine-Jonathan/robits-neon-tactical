import { test, expect } from "@playwright/test";
import { mockApi, makeState } from "./mock-api";

/** Mobile player cells: 3 per row, centered, coin icon after count. */
for (const width of [320, 360, 390, 430]) {
  test(`players 3 per row centered at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await mockApi(page, makeState());
    await page.goto("/arcade?test=true&gridSize=12&coinsToWin=10&botCount=5&cardHandSize=3&forceNew=true");
    await expect(page.getByTestId("circle-players")).toBeVisible({ timeout: 15000 });
    await page.getByTestId("circle-players").click();
    const display = page.getByTestId("score-display");
    await expect(display).toBeVisible({ timeout: 15000 });
    const rows = display.locator(":scope > div");
    await expect(rows).toHaveCount(2);
    await expect(rows.nth(0).locator(":scope > div")).toHaveCount(3);
    await expect(rows.nth(1).locator(":scope > div")).toHaveCount(3);
    const geo = await display.evaluate((el) => {
      const cell = el.querySelector(":scope > div > div")!;
      const avatar = cell.firstElementChild!.firstElementChild!.getBoundingClientRect();
      const texts = Array.from(cell.querySelectorAll("span"));
      const coin = texts.find((s) => s.children.length === 0 && /^\d+\/\d+$/.test(s.textContent?.trim() || ""))!;
      const name = coin.parentElement!.previousElementSibling!.getBoundingClientRect();
      const coinRow = coin.parentElement!.getBoundingClientRect();
      const icon = coin.nextElementSibling!.getBoundingClientRect();
      const cellBox = cell.getBoundingClientRect();
      const group = cell.firstElementChild!.getBoundingClientRect();
      return {
        avatarCenter: avatar.y + avatar.height / 2,
        boundary: (name.bottom + coinRow.top) / 2,
        iconAfterCount: icon.x >= coin.getBoundingClientRect().right - 1,
        groupCenterX: group.x + group.width / 2,
        cellCenterX: cellBox.x + cellBox.width / 2,
        groupCenterY: group.y + group.height / 2,
        cellCenterY: cellBox.y + cellBox.height / 2,
      };
    });
    expect(Math.abs(geo.avatarCenter - geo.boundary)).toBeLessThanOrEqual(2);
    expect(geo.iconAfterCount).toBe(true);
    expect(Math.abs(geo.groupCenterX - geo.cellCenterX)).toBeLessThanOrEqual(2);
    expect(Math.abs(geo.groupCenterY - geo.cellCenterY)).toBeLessThanOrEqual(2);
    await display.screenshot({ path: `test-results/mobile-players-${width}.png` });
  });
}

for (const theme of ["neon", "daylight"] as const) {
  test(`warp border distinction in ${theme}`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.addInitScript((selectedTheme) => {
      localStorage.setItem("robits_theme", selectedTheme);
    }, theme);
    await mockApi(page, makeState());
    await page.goto("/arcade?test=true&gridSize=12&coinsToWin=10&botCount=1&forceNew=true");
    await expect(page.getByTestId("circle-players")).toBeVisible({ timeout: 15000 });
    await page.getByTestId("circle-players").click();
    await expect(page.getByTestId("score-display")).toBeVisible({ timeout: 15000 });
    await expect(page.getByTestId("warp-pair-label")).toHaveCount(0);
    const borders = page.getByTestId("warp-pair-border");
    if (await borders.count()) {
      const styles = await borders.evaluateAll((els) =>
        els.map((el) => getComputedStyle(el).borderTopStyle)
      );
      expect(styles.every((s) => ["solid", "dashed", "dotted", "double"].includes(s))).toBe(true);
    }
    await page.screenshot({ path: `test-results/warp-border-${theme}.png` });
  });
}
