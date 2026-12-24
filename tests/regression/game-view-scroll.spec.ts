import { test, expect } from "@playwright/test";
import { mockApi, makeState } from "./mock-api";

/**
 * Game views must fit the phone viewport exactly: no vertical page
 * scroll (footer/banner/nested 100vh wrappers used to add height)
 * and no horizontal scroll. Board/program stay usable inside.
 */
for (const viewport of [
  { width: 412, height: 915 },
  { width: 390, height: 844 },
  { width: 360, height: 740 },
]) {
  test.describe(`game view fits ${viewport.width}x${viewport.height}`, () => {
    test.use({ viewport, isMobile: true, hasTouch: true });

    for (const [name, path] of [
      ["arcade", "/arcade?botCount=3"],
      ["multiplayer", "/game/42"],
    ] as const) {
      test(`${name} has no page scroll`, async ({ page }) => {
        await mockApi(page, makeState({ gameStatus: "active" }));
        await page.goto(path);
        await expect(page.getByText(/PLAYERS/i).first()).toBeVisible({ timeout: 15000 });
        const m = await page.evaluate(() => ({
          iw: innerWidth,
          ih: innerHeight,
          deSW: document.documentElement.scrollWidth,
          deSH: document.documentElement.scrollHeight,
          bSW: document.body.scrollWidth,
          bSH: document.body.scrollHeight,
        }));
        expect(m.deSW).toBeLessThanOrEqual(m.iw);
        expect(m.bSW).toBeLessThanOrEqual(m.iw);
        expect(m.deSH).toBeLessThanOrEqual(m.ih);
        expect(m.bSH).toBeLessThanOrEqual(m.ih);
        // No footer in the game view; the circle bar is the bottom.
        await expect(page.getByRole("contentinfo")).toHaveCount(0);
        await expect(page.getByTestId("circle-bar")).toBeVisible();
        await expect(page.getByTestId("active-program")).toBeVisible();
      });
    }
  });
}
