import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { mockApi, makeState } from "./mock-api";

/**
 * Portal guest mode (/play): one click into a guest match vs
 * labeled bots, no account/purchase/consent/changelog chrome,
 * keyboard playable, axe clean. This is the embed surface for
 * game portals, so first paint must be the game itself.
 */
test.use({ viewport: { width: 1280, height: 800 } });

test("portal entry lands in guest match with no chrome", async ({ page }) => {
  const state = makeState();
  await mockApi(page, state);
  // Even with analytics configured and consent unknown, no banner.
  await page.addInitScript(() => {
    localStorage.removeItem("robits_analytics_consent");
    localStorage.removeItem("guest_arcade_state");
  });
  await page.goto("/play");
  await expect(page.getByTestId("game-grid")).toBeVisible({ timeout: 15000 });
  await expect(page.getByTestId("circle-bar")).toBeVisible();
  // No consent, changelog, feedback, exit-to-menu, or account UI.
  await expect(page.getByRole("button", { name: /accept|decline/i })).toHaveCount(0);
  await expect(page.getByText(/what's new|changelog/i)).toHaveCount(0);
  await expect(page.getByText(/exit to menu/i)).toHaveCount(0);
  await expect(page.getByRole("link", { name: /log in|sign up|register/i })).toHaveCount(0);
  const results = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
    .analyze();
  const serious = results.violations.filter(
    (v) => v.impact === "critical" || v.impact === "serious"
  );
  expect(serious, serious.map((v) => `${v.id} (${v.nodes.length})`).join(", ")).toEqual([]);
  // Bots are labeled in the players panel.
  await page.getByTestId("circle-players").click();
  await expect(page.getByText("BOT").first()).toBeVisible();
});

test("portal mode survives blocked localStorage", async ({ page }) => {
  const state = makeState();
  await mockApi(page, state);
  await page.addInitScript(() => {
    const blocked = () => { throw new Error("storage blocked"); };
    Storage.prototype.getItem = blocked;
    Storage.prototype.setItem = blocked;
    Storage.prototype.removeItem = blocked;
  });
  await page.goto("/play");
  await expect(page.getByTestId("game-grid")).toBeVisible({ timeout: 15000 });
  await expect(page.getByTestId("circle-bar")).toBeVisible();
});
