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
  // Bots are labeled on the board itself, not only in panels.
  await expect(page.locator('[data-testid^="bot-nameplate-"]').first()).toBeVisible();
  await expect(page.locator('[data-testid^="bot-nameplate-"]').first()).toContainText("BOT");
  // Landing is whole-board: no intro zoom banner, grid fits viewport.
  await expect(page.getByText(/game starting/i)).toHaveCount(0);
  const gridBox = await page.getByTestId("game-grid").boundingBox();
  expect(gridBox).toBeTruthy();
  expect(gridBox!.x).toBeGreaterThanOrEqual(0);
  expect(gridBox!.y).toBeGreaterThanOrEqual(0);
  expect(gridBox!.x + gridBox!.width).toBeLessThanOrEqual(1280);
  expect(gridBox!.y + gridBox!.height).toBeLessThanOrEqual(800);
  // No profile links anywhere in portal mode.
  await expect(page.getByRole("link", { name: /profile/i })).toHaveCount(0);
  // Bots are also labeled in the pinned desktop players strip
  // (1280px is the desktop rail layout; there is no Players tab).
  await expect(page.getByTestId("desktop-players")).toBeVisible();
  await expect(page.getByTestId("desktop-players").getByText("BOT").first()).toBeVisible();
  await expect(page.getByRole("link", { name: /profile/i })).toHaveCount(0);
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

test("portal new game asks for confirmation and closes menu", async ({ page }) => {
  const state = makeState();
  await mockApi(page, state);
  await page.addInitScript(() => localStorage.removeItem("guest_arcade_state"));
  await page.goto("/play");
  await expect(page.getByTestId("game-grid")).toBeVisible({ timeout: 15000 });
  await page.getByTestId("circle-settings").click();
  await page.getByRole("button", { name: /new game/i }).click();
  await expect(page.getByRole("alertdialog", { name: /start a new game/i })).toBeVisible();
  await page.getByRole("button", { name: /keep playing/i }).click();
  await expect(page.getByRole("alertdialog")).toHaveCount(0);
  await page.getByRole("button", { name: /new game/i }).click();
  await page.getByRole("button", { name: /yes, new game/i }).click();
  await expect(page.getByTestId("arena-panel-settings")).toHaveCount(0);
  await expect(page.getByTestId("game-grid")).toBeVisible();
  await expect(page.getByText(/previous turn program/i)).toHaveCount(0);
});

test("portal iframe makes zero auth, tracking, or ad requests", async ({ page }) => {
  const state = makeState();
  const forbidden: string[] = [];
  page.on("request", (request) => {
    const url = request.url();
    if (
      url.includes("/.netlify/functions/") ||
      url.includes("googletagmanager.com") ||
      url.includes("pagead2.googlesyndication.com") ||
      url.includes("posthog.com")
    ) {
      forbidden.push(url);
    }
  });
  await mockApi(page, state);
  // Worst case: an existing login and granted analytics consent in
  // storage, with dummy GTM/AdSense/PostHog configured in the
  // regression build. Portal startup must still sync nothing and
  // load no tracking or ad code.
  await page.addInitScript(() => {
    localStorage.setItem("authToken", "portal-test-token");
    localStorage.setItem("robits_analytics_consent", "granted");
    localStorage.removeItem("guest_arcade_state");
  });
  await page.route("**/portal-host", (route) =>
    route.fulfill({
      contentType: "text/html",
      body: '<iframe title="Robits portal embed" src="/play" width="1280" height="800"></iframe>',
    })
  );
  await page.goto("/portal-host");
  const frame = page.frameLocator("iframe");
  await expect(frame.getByTestId("game-grid")).toBeVisible({ timeout: 15000 });
  await expect(frame.getByTestId("circle-bar")).toBeVisible();
  // Exercise panels that push analytics/GTM events outside portal mode.
  await frame.getByTestId("circle-settings").click();
  await expect(frame.getByTestId("arena-panel-settings")).toBeVisible();
  await frame.getByTestId("circle-cards").click();
  await expect(frame.getByTestId("desktop-players").getByText("BOT").first()).toBeVisible();
  await page.waitForTimeout(1000);
  expect(state.calls).toEqual([]);
  expect(forbidden).toEqual([]);
  const frameState = await frame.locator("body").evaluate(() => ({
    dataLayer: (window as any).dataLayer,
    trackingScripts: Array.from(document.scripts)
      .map((s) => s.src)
      .filter((src) => /googletagmanager|pagead2/.test(src)),
  }));
  expect(frameState.dataLayer).toBeUndefined();
  expect(frameState.trackingScripts).toEqual([]);
});
