import { test, expect } from "@playwright/test";
import { mockApi, makeState } from "./mock-api";

/**
 * Release-readiness geometry/animation checks:
 * - desktop Program sheet does not cover the bottom board rows
 *   (board refits above the sheet), registers are not clipped at
 *   the top edge;
 * - conveyor belts are static outside the conveyor movement
 *   phase, every belt scrolls during it, and the rider glides;
 * - constant palette order Left/Forward/Right/Stay/Laser;
 * - theme switching from the in-game Menu accordion (8 themes,
 *   applies immediately, persists per device).
 */
test.describe("release readiness", () => {
  test("desktop: program sheet above board bottom, registers unclipped", async ({ page }) => {
    await page.setViewportSize({ width: 1400, height: 900 });
    await mockApi(page, makeState());
    await page.goto("/arcade?test=true&gridSize=12&coinsToWin=10&botCount=3&cardHandSize=3&forceNew=true");
    await expect(page.getByTestId("game-grid")).toBeVisible({ timeout: 15000 });
    await page.waitForTimeout(3200); // intro zoom settles

    const slotBox = (await page.getByTestId("program-registers").locator("> li").first().boundingBox())!;
    expect(slotBox.y).toBeGreaterThanOrEqual(3);
    expect(slotBox.y).toBeLessThanOrEqual(8);

    await page.getByTestId("circle-program").click();
    const panel = page.getByTestId("arena-panel-program");
    await expect(panel).toBeVisible();
    await page.waitForTimeout(900); // sheet + board refit settle
    const panelBox = (await panel.boundingBox())!;
    const gridBox = (await page.getByTestId("game-grid").boundingBox())!;
    expect(gridBox.y + gridBox.height).toBeLessThanOrEqual(panelBox.y + 2);
    await page.screenshot({ path: "test-results/release-desktop-program-sheet.png" });
  });

  test("conveyor: static while programming, all belts scroll + rider glides in phase", async ({ page }) => {
    await page.setViewportSize({ width: 1000, height: 800 });
    await page.addInitScript(() => localStorage.setItem("always_skip_playback", "false"));
    await mockApi(page, makeState());
    await page.goto("/arcade?scenario=conveyor-chain&test=true");
    await expect(page.getByTestId("game-grid")).toBeVisible({ timeout: 15000 });
    await page.waitForTimeout(3200);

    const belts = page.getByTestId("conveyor-belt");
    await expect(belts).toHaveCount(4);
    for (const belt of await belts.all()) {
      await expect(belt).toHaveAttribute("data-conveyor-moving", "false");
    }
    await expect(page.locator(".conveyor-panels-scroll")).toHaveCount(0);

    await page.getByTestId("circle-program").click();
    await page.getByRole("button", { name: "FORWARD", exact: true }).click();
    await page.getByRole("button", { name: "LOCK PROGRAM", exact: true }).click();

    // During the conveyor phase every belt (occupied or not)
    // scrolls and the rider glides instead of snapping.
    await expect
      .poll(async () => page.locator('[data-conveyor-moving="true"]').count(), { timeout: 20000 })
      .toBe(4);
    await expect(page.locator(".conveyor-panels-scroll")).toHaveCount(4);
    await expect(page.locator('[data-testid^="conveyor-glide-"]')).toHaveCount(1);
    await page.screenshot({ path: "test-results/release-conveyor-phase.png" });
  });

  test("conveyor reduced motion: belts still, no glide animation", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.setViewportSize({ width: 1000, height: 800 });
    await page.addInitScript(() => localStorage.setItem("always_skip_playback", "false"));
    await mockApi(page, makeState());
    await page.goto("/arcade?scenario=conveyor-chain&test=true");
    await expect(page.getByTestId("game-grid")).toBeVisible({ timeout: 15000 });
    await page.waitForTimeout(1500);
    await page.getByTestId("circle-program").click();
    await page.getByRole("button", { name: "FORWARD", exact: true }).click();
    await page.getByRole("button", { name: "LOCK PROGRAM", exact: true }).click();
    await expect
      .poll(async () => page.locator('[data-conveyor-moving="true"]').count(), { timeout: 20000 })
      .toBe(4);
    const animations = await page.locator(".conveyor-panels-scroll").evaluateAll((els) =>
      els.map((el) => getComputedStyle(el).animationDuration)
    );
    // Reduced-motion block collapses animation duration.
    for (const d of animations) expect(parseFloat(d)).toBeLessThan(0.05);
  });

  test("constant palette order and theme accordion in game Menu", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await mockApi(page, makeState());
    await page.goto("/arcade?test=true&gridSize=12&coinsToWin=10&botCount=3&cardHandSize=3&forceNew=true");
    await expect(page.getByTestId("game-grid")).toBeVisible({ timeout: 15000 });
    await page.waitForTimeout(1500);

    await page.getByTestId("circle-program").click();
    const palette = page.getByTestId("move-commands");
    await expect(palette).toBeVisible();
    const labels = await palette.locator("button").allTextContents();
    expect(labels.map((s) => s.trim())).toEqual(["LEFT", "FORWARD", "RIGHT", "STAY", "LASER"]);
    await expect(page.getByTestId("special-commands")).toHaveCount(0);

    await page.getByTestId("circle-settings").click();
    await page.getByRole("button", { name: /Theme/ }).click();
    const radios = page.getByRole("radio", { name: /Neon Tactical|Forge Ops|Void Reactor|Verdant Neon|Daylight Circuit|Blueprint Paper|Solar Paper|Verdant Light/ });
    await expect(radios).toHaveCount(8);
    await page.getByText("Verdant Neon").click();
    await expect.poll(() => page.evaluate(() => document.documentElement.dataset.theme)).toBe("verdant");
    await expect.poll(() => page.evaluate(() => localStorage.getItem("robits_theme"))).toBe("verdant");
    await page.screenshot({ path: "test-results/release-theme-menu.png" });

    // Persists across reload (per-device).
    await page.reload();
    await expect(page.getByTestId("game-grid")).toBeVisible({ timeout: 15000 });
    await expect.poll(() => page.evaluate(() => document.documentElement.dataset.theme)).toBe("verdant");
  });
});
