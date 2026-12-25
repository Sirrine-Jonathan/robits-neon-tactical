import { test, expect } from "@playwright/test";
import { mockApi, makeState } from "./mock-api";

/**
 * Polytopia-style layout v3: program slots full width at the top
 * (no other text), board fills the height between, four circle
 * buttons at the bottom (Settings, Players, Program, Cards) each
 * Settings fullscreen; Players/Program/Cards lower sheets with a round Back button.
 */
test.describe("polytopia circle buttons", () => {
  test("desktop: slots on top, circles in order, lower panels with round Back", async ({ page }) => {
    await page.setViewportSize({ width: 1400, height: 900 });
    await mockApi(page, makeState());
    await page.goto("/arcade?test=true&gridSize=12&coinsToWin=10&botCount=3&cardHandSize=3&forceNew=true");
    await expect(page.getByTestId("game-grid")).toBeVisible({ timeout: 15000 });
    await page.waitForTimeout(800);

    const order = await page.getByTestId("circle-bar").locator("button").evaluateAll((els) =>
      els.map((el) => el.getAttribute("data-testid"))
    );
    expect(order).toEqual(["circle-settings", "circle-players", "circle-program", "circle-cards"]);

    // Top strip is just the slots, full width, no turn text.
    const strip = page.getByTestId("active-program");
    const stripBox = (await strip.boundingBox())!;
    expect(stripBox.width).toBeGreaterThanOrEqual(1396);
    // Program pins to the very top: no band above the slots.
    expect(stripBox.y).toBeLessThanOrEqual(0.5);
    const slotBox = (await strip.locator("ol > li").first().boundingBox())!;
    expect(slotBox.y).toBeLessThanOrEqual(0.5);
    await expect(page.getByTestId("turn-phase")).toHaveCount(0);

    // Board fills the height between strip and circle bar.
    const gridBox = (await page.getByTestId("game-grid").boundingBox())!;
    const barBox = (await page.getByTestId("circle-bar").boundingBox())!;
    expect(gridBox.y).toBeLessThanOrEqual(stripBox.y + stripBox.height + 2);
    expect(gridBox.y + gridBox.height).toBeGreaterThanOrEqual(barBox.y - 2);
    // Circles pin to the very bottom: no band below them.
    expect(barBox.y + barBox.height).toBeGreaterThanOrEqual(899.5);
    const circleBox = (await page.getByTestId("circle-settings").boundingBox())!;
    expect(circleBox.y + circleBox.height).toBeGreaterThanOrEqual(899.5);
    await page.screenshot({ path: "test-results/polytopia-v3-desktop-board.png" });

    // Program opens as a lower sheet; queue two moves; round Back centered at bottom.
    await page.getByTestId("circle-program").click();
    const panel = page.getByTestId("arena-panel-program");
    await expect(panel).toBeVisible();
    const panelBox = (await panel.boundingBox())!;
    expect(panelBox.width).toBeGreaterThanOrEqual(1400);
    expect(panelBox.height).toBeLessThan(900);
    expect(panelBox.y).toBeGreaterThan(0);
    await expect(page.getByTestId("panel-program-slots")).toHaveCount(0);
    await page.getByRole("button", { name: "FORWARD", exact: true }).click();
    await page.getByRole("button", { name: "RIGHT", exact: true }).click();
    await expect(strip.getByRole("button", { name: /Forward, click to remove/ })).toBeVisible();
    const backBox = (await page.getByTestId("panel-back").boundingBox())!;
    expect(backBox.width).toBeLessThan(200);
    expect(Math.abs(backBox.x + backBox.width / 2 - 700)).toBeLessThan(2);
    expect(backBox.y + backBox.height).toBeLessThanOrEqual(900);
    await page.screenshot({ path: "test-results/polytopia-v3-desktop-program.png" });
    await page.getByTestId("panel-back").click();
    await expect(panel).toBeHidden();
    await expect(strip.getByRole("button", { name: /Forward, click to remove/ })).toBeVisible();

    for (const id of ["cards", "players", "settings"]) {
      await page.getByTestId(`circle-${id}`).click();
      const p = page.getByTestId(`arena-panel-${id}`);
      await expect(p).toBeVisible();
      const box = (await p.boundingBox())!;
      if (id === "settings") expect(box.height).toBeGreaterThanOrEqual(900);
      else expect(box.height).toBeLessThan(900);
      if (id === "settings") {
        await p.getByRole("button", { name: /Game Info/ }).click();
        await expect(p.getByText("Special timing")).toBeVisible();
        await p.getByRole("button", { name: /Intel/ }).click();
        await expect(p.getByText(/Hazard Intel|LIGHTNING|CONVEYOR/i).first()).toBeVisible();
      }
      await page.screenshot({ path: `test-results/polytopia-v3-desktop-${id}.png` });
      await page.getByTestId("panel-back").click();
      await expect(p).toBeHidden();
    }
  });

  test("mobile: board full height, lower panels, round Back, no zoom bar", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await mockApi(page, makeState());
    await page.goto("/arcade?test=true&gridSize=12&coinsToWin=10&botCount=3&cardHandSize=3&forceNew=true");
    await expect(page.getByTestId("game-grid")).toBeVisible({ timeout: 15000 });
    await page.waitForTimeout(800);

    const stripBox = (await page.getByTestId("active-program").boundingBox())!;
    expect(stripBox.width).toBeGreaterThanOrEqual(388);
    expect(stripBox.y).toBeLessThanOrEqual(0.5);
    const slotBox = (await page.getByTestId("active-program").locator("ol > li").first().boundingBox())!;
    expect(slotBox.y).toBeLessThanOrEqual(0.5);
    const gridBox = (await page.getByTestId("game-grid").boundingBox())!;
    const barBox = (await page.getByTestId("circle-bar").boundingBox())!;
    // No empty bands: board spans strip to circle bar.
    expect(gridBox.y).toBeLessThanOrEqual(stripBox.y + stripBox.height + 2);
    expect(gridBox.y + gridBox.height).toBeGreaterThanOrEqual(barBox.y - 2);
    expect(barBox.y + barBox.height).toBeGreaterThanOrEqual(843.5);
    const circleBox = (await page.getByTestId("circle-settings").boundingBox())!;
    expect(circleBox.y + circleBox.height).toBeGreaterThanOrEqual(843.5);
    await expect(page.getByTestId("board-toolbar")).toBeHidden();
    const playBg = await page.getByTestId("play-area").evaluate((el) => getComputedStyle(el).backgroundColor);
    const barBg = await page.getByTestId("circle-bar").evaluate((el) => getComputedStyle(el).backgroundColor);
    expect(playBg).toBe(barBg);
    for (const theme of ["neon", "forge", "void", "daylight", "blueprint", "solar"]) {
      const colors = await page.evaluate((t) => {
        document.documentElement.dataset.theme = t;
        return [
          getComputedStyle(document.querySelector('[data-testid="play-area"]')!).backgroundColor,
          getComputedStyle(document.querySelector('[data-testid="circle-bar"]')!).backgroundColor,
          getComputedStyle(document.querySelector('[data-testid="tile-0-0"]')!).backgroundColor,
          getComputedStyle(document.querySelector('[data-testid="tile-0-0"]')!).borderTopColor,
        ];
      }, theme);
      expect(colors[0], theme).toBe(colors[1]);
      expect(colors[2], `${theme} tile`).not.toBe(colors[0]);
      expect(colors[3], `${theme} tile border`).not.toBe(colors[2]);
      await page.screenshot({ path: `test-results/grid-tiles-${theme}.png` });
    }
    await page.evaluate(() => { document.documentElement.dataset.theme = "neon"; });
    await page.screenshot({ path: "test-results/polytopia-v3-mobile-board.png" });

    await page.getByTestId("circle-program").click();
    await expect(page.getByTestId("arena-panel-program")).toBeVisible();
    await page.getByRole("button", { name: "FORWARD", exact: true }).click();
    await page.screenshot({ path: "test-results/polytopia-v3-mobile-program.png" });
    await page.getByTestId("panel-back").click();
    await expect(page.getByTestId("arena-panel-program")).toBeHidden();

    await page.getByTestId("circle-cards").click();
    const cards = page.getByTestId("arena-panel-cards");
    await expect(cards).toBeVisible();
    const cardsBox = (await cards.boundingBox())!;
    expect(cardsBox.height).toBeLessThan(844); expect(cardsBox.y).toBeGreaterThan(0);
    await page.screenshot({ path: "test-results/polytopia-v3-mobile-cards.png" });
    await page.getByTestId("panel-back").click();
    await expect(cards).toBeHidden();
  });
});
