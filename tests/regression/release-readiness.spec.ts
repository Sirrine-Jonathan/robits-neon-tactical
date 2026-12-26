import { test, expect } from "@playwright/test";
import { mockApi, makeState, waitForBoardSettled } from "./mock-api";

/**
 * Release-readiness geometry/animation checks:
 * - desktop Program sheet does not cover the bottom board rows
 *   (board refits above the sheet), registers are not clipped at
 *   the top edge;
 * - conveyor belts are static outside the conveyor movement
 *   phase, every belt scrolls during it, and the rider glides;
 * - constant palette order Left/Forward/Right/Stay (Laser is a card);
 * - theme switching from the in-game Menu accordion (8 themes,
 *   applies immediately, persists per device).
 */

/**
 * The conveyor phase is transient (well under a second), so a
 * Playwright poll can sample either side of it under load and
 * miss it entirely. Record the phase in-page at 50ms intervals
 * before locking, then assert on what was observed.
 */
async function recordConveyorPhase(page: any) {
  await page.evaluate(() => {
    const seen = { maxMoving: 0, maxPanels: 0, glide: false, durations: [] as string[] };
    (window as any).__conveyorSeen = seen;
    (window as any).__conveyorTimer = setInterval(() => {
      const moving = document.querySelectorAll('[data-conveyor-moving="true"]').length;
      const panels = document.querySelectorAll(".conveyor-panels-scroll");
      seen.maxMoving = Math.max(seen.maxMoving, moving);
      seen.maxPanels = Math.max(seen.maxPanels, panels.length);
      if (document.querySelector('[data-testid^="conveyor-glide-"]')) seen.glide = true;
      if (panels.length && !seen.durations.length) {
        seen.durations = [...panels].map((el) => getComputedStyle(el).animationDuration);
      }
    }, 50);
  });
}
async function conveyorSeen(page: any) {
  return page.evaluate(() => (window as any).__conveyorSeen);
}

test.describe("release readiness", () => {
  test("desktop: program sheet above board bottom, registers unclipped", async ({ page }) => {
    await page.setViewportSize({ width: 1400, height: 900 });
    await mockApi(page, makeState());
    await page.goto("/arcade?test=true&gridSize=12&coinsToWin=10&botCount=3&cardHandSize=3&forceNew=true");
    await expect(page.getByTestId("game-grid")).toBeVisible({ timeout: 15000 });
    await waitForBoardSettled(page);

    const slotBox = (await page.getByTestId("program-registers").locator("> li").first().boundingBox())!;
    expect(slotBox.y).toBeGreaterThanOrEqual(3);
    expect(slotBox.y).toBeLessThanOrEqual(8);

    await page.getByTestId("circle-program").click();
    const panel = page.getByTestId("arena-panel-program");
    await expect(panel).toBeVisible();
    // Sheet + board refit settle asynchronously; poll the fit.
    await expect.poll(async () => {
      const panelBox = await panel.boundingBox();
      const gridBox = await page.getByTestId("game-grid").boundingBox();
      if (!panelBox || !gridBox) return 999;
      return gridBox.y + gridBox.height - panelBox.y;
    }, { timeout: 20000 }).toBeLessThanOrEqual(2);
    await page.screenshot({ path: "test-results/release-desktop-program-sheet.png" });
  });

  test("conveyor: static while programming, all belts scroll + rider glides in phase", async ({ page }) => {
    await page.setViewportSize({ width: 1000, height: 800 });
    await page.addInitScript(() => localStorage.setItem("always_skip_playback", "false"));
    await mockApi(page, makeState());
    await page.goto("/arcade?scenario=conveyor-chain&test=true");
    await expect(page.getByTestId("game-grid")).toBeVisible({ timeout: 15000 });
    await waitForBoardSettled(page);

    const belts = page.getByTestId("conveyor-belt");
    await expect(belts).toHaveCount(4);
    for (const belt of await belts.all()) {
      await expect(belt).toHaveAttribute("data-conveyor-moving", "false");
    }
    await expect(page.locator(".conveyor-panels-scroll")).toHaveCount(0);

    await recordConveyorPhase(page);
    await page.getByTestId("circle-program").click();
    await page.getByRole("button", { name: "FORWARD", exact: true }).click();
    await page.getByRole("button", { name: "LOCK PROGRAM", exact: true }).click();

    // During the conveyor phase every belt (occupied or not)
    // scrolls and the rider glides instead of snapping.
    await expect
      .poll(async () => (await conveyorSeen(page)).maxMoving, { timeout: 30000 })
      .toBe(4);
    const seen = await conveyorSeen(page);
    expect(seen.maxPanels).toBe(4);
    expect(seen.glide).toBe(true);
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
    await recordConveyorPhase(page);
    await page.getByTestId("circle-program").click();
    await page.getByRole("button", { name: "FORWARD", exact: true }).click();
    await page.getByRole("button", { name: "LOCK PROGRAM", exact: true }).click();
    await expect
      .poll(async () => (await conveyorSeen(page)).maxMoving, { timeout: 30000 })
      .toBe(4);
    const animations: string[] = (await conveyorSeen(page)).durations;
    expect(animations.length).toBeGreaterThan(0);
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
    expect(labels.map((s) => s.trim())).toEqual(["LEFT", "FORWARD", "RIGHT", "STAY"]);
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
