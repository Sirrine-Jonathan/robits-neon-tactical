import { test, expect } from "@playwright/test";
import { mockApi, makeState } from "./mock-api";

/** Players panel: single column of compact full-width rows,
 * robot left, name after it, coin count + icon far right. */
for (const width of [320, 360, 390, 430]) {
  test(`players single-column rows at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await mockApi(page, makeState());
    await page.goto("/arcade?test=true&gridSize=12&coinsToWin=10&botCount=5&cardHandSize=3&forceNew=true");
    await expect(page.getByTestId("circle-players")).toBeVisible({ timeout: 15000 });
    await page.getByTestId("circle-players").click();
    const panel = page.getByTestId("arena-panel-players");
    await expect(panel).toBeVisible({ timeout: 15000 });
    await expect(panel.locator("h2")).toHaveCount(0);
    const rows = panel.locator('[data-testid^="player-row-"]');
    await expect(rows).toHaveCount(6);
    const boxes = await rows.evaluateAll((els) => els.map((el) => {
      const r = el.getBoundingClientRect();
      return { x: r.x, y: r.y, width: r.width, height: r.height };
    }));
    for (let i = 0; i < boxes.length; i++) {
      expect(boxes[i].height).toBeLessThanOrEqual(50);
      expect(Math.abs(boxes[i].x - boxes[0].x)).toBeLessThanOrEqual(0.5);
      expect(Math.abs(boxes[i].width - boxes[0].width)).toBeLessThanOrEqual(0.5);
      if (i > 0) expect(boxes[i].y).toBeGreaterThan(boxes[i - 1].y);
    }
    const geo = await rows.first().evaluate((el) => {
      const row = el.getBoundingClientRect();
      const spans = Array.from(el.querySelectorAll("span"));
      const coin = spans.find((s) => s.children.length === 0 && /^\d+\/\d+$/.test(s.textContent?.trim() || ""))!;
      const icon = coin.nextElementSibling!.getBoundingClientRect();
      return {
        coinRightGap: row.right - icon.right,
        iconAfterCount: icon.x >= coin.getBoundingClientRect().right - 1,
      };
    });
    expect(geo.iconAfterCount).toBe(true);
    expect(geo.coinRightGap).toBeLessThanOrEqual(12);
    await panel.screenshot({ path: `test-results/mobile-players-${width}.png` });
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
