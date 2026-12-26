import { test, expect } from "@playwright/test";
import { mockApi, makeState } from "./mock-api";

/**
 * Release-cleanup regressions (2026-12-26):
 * - changelog v4 shows the Dec 26 date, accurate constant/card
 *   copy, no disabled Warp/Forward 3 advertising, and no
 *   duplicated lightning clause;
 * - setup offers exactly the 10 enabled card types (Warp Alpha/
 *   Beta/Gamma and Forward 3 are disabled for release);
 * - the analytics consent banner floats above the game circle
 *   buttons instead of covering them, and is suppressed in the
 *   tutorial so it cannot cover the tutorial bar/NEXT (the
 *   regression build sets a dummy PostHog key so the banner can
 *   render; mockApi seeds consent=denied for every other spec).
 */

test.describe("release cleanup", () => {
  test("changelog v4: Dec 26 date, accurate copy, no disabled cards, no duplicate", async ({
    page,
  }) => {
    const state = makeState({ lastSeenChangelogVersion: null });
    await mockApi(page, state);
    await page.goto("/lobby?changelogPreview=1");

    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    await expect(
      dialog.getByRole("heading", {
        name: /floating registers, circle buttons, and new cards/i,
      })
    ).toBeVisible();
    await expect(dialog.locator("time").first()).toHaveAttribute(
      "datetime",
      "2026-12-26"
    );
    await expect(dialog).toContainText("December 26, 2026");
    await expect(dialog).toContainText(
      "Constant moves are now Left, Forward, Right, Stay, and Laser."
    );
    await expect(dialog).toContainText(
      "Backward, Shoot, Shield, Blast, and Mine are cards you play from your hand."
    );
    await expect(dialog).toContainText(
      "Magnet Pull collects every coin next to you."
    );
    await expect(dialog).toContainText(/Conveyors now carry riders after each register/);

    const text = (await dialog.textContent()) ?? "";
    expect(text).not.toMatch(/Warp (Alpha|Beta|Gamma)/);
    expect(text).not.toContain("Forward 3");
    expect(text.match(/lightning rerolls after lock-in/g)).toHaveLength(1);
  });

  test("setup offers exactly the 10 enabled cards, no Warp or Forward 3", async ({
    page,
  }) => {
    const state = makeState();
    await mockApi(page, state);
    await page.goto("/");
    const group = page.getByRole("group", { name: "Enabled cards" });
    await expect(group).toBeVisible({ timeout: 15000 });

    const labels = await group
      .getByRole("checkbox")
      .evaluateAll((els) => els.map((el) => el.getAttribute("aria-label")));
    expect(labels).toEqual([
      "Double Forward card",
      "U-Turn card",
      "Sidestep Left card",
      "Sidestep Right card",
      "Magnet Pull card",
      "Backward card",
      "Shoot card",
      "Shield card",
      "Blast card",
      "Mine card",
    ]);
    for (const name of [
      "Warp Alpha card",
      "Warp Beta card",
      "Warp Gamma card",
      "Forward 3 card",
    ]) {
      await expect(page.getByRole("checkbox", { name })).toHaveCount(0);
    }
  });

  test("consent banner floats above the circle buttons and circles stay tappable", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const state = makeState();
    await mockApi(page, state);
    // Undo mockApi's consent=denied seed, so the banner shows like
    // a first visit with analytics configured.
    await page.addInitScript(() => {
      localStorage.removeItem("robits_analytics_consent");
    });
    await page.goto(
      "/arcade?test=true&gridSize=12&coinsToWin=10&botCount=3&cardHandSize=3&forceNew=true"
    );
    await expect(page.getByTestId("game-grid")).toBeVisible({ timeout: 15000 });

    const banner = page.getByTestId("analytics-consent-banner");
    await expect(banner).toBeVisible();
    const bannerBox = (await banner.boundingBox())!;
    const barBox = (await page.getByTestId("circle-bar").boundingBox())!;
    // Banner bottom edge sits at or above the circle bar top.
    expect(bannerBox.y + bannerBox.height).toBeLessThanOrEqual(barBox.y + 1);

    // Every circle is reachable with the banner up.
    for (const id of ["settings", "players", "program", "cards"]) {
      const circle = page.getByTestId(`circle-${id}`);
      await expect(circle).toBeVisible();
      const box = (await circle.boundingBox())!;
      expect(box.y, id).toBeGreaterThanOrEqual(bannerBox.y + bannerBox.height - 1);
    }
    await page.getByTestId("circle-program").click();
    await expect(page.getByTestId("arena-panel-program")).toBeVisible();
    await page.getByTestId("circle-program").click();
    await expect(page.getByTestId("arena-panel-program")).toBeHidden();

    // Declining dismisses it and records the choice on this device.
    await banner.getByRole("button", { name: "No thanks" }).click();
    await expect(banner).toBeHidden();
    await expect
      .poll(() =>
        page.evaluate(() => localStorage.getItem("robits_analytics_consent"))
      )
      .toBe("denied");
  });

  test("consent banner is suppressed in the tutorial so NEXT stays reachable", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const state = makeState();
    await mockApi(page, state);
    // Fresh profile: no consent choice yet.
    await page.addInitScript(() => {
      localStorage.removeItem("robits_analytics_consent");
    });
    await page.goto("/arcade?tutorial=0&forceNew=true");
    await expect(
      page.getByText("This is you. First to 3 coins wins.", { exact: true })
    ).toBeVisible({ timeout: 15000 });
    // No banner covering the tutorial bar...
    await expect(page.getByTestId("analytics-consent-banner")).toHaveCount(0);
    // ...and NEXT actually advances the tutorial.
    await page.getByRole("button", { name: "Next", exact: true }).click();
    await expect(page.getByText("Tap Players.", { exact: true })).toBeVisible();

    // Consent was not consumed: the banner shows once the tutorial
    // is over (non-tutorial page, still no choice recorded).
    await page.goto("/arcade?test=true&gridSize=12&coinsToWin=10&botCount=1&forceNew=true");
    await expect(page.getByTestId("analytics-consent-banner")).toBeVisible({
      timeout: 15000,
    });
  });
});
