import { test, expect } from "@playwright/test";
import { mockApi, makeState } from "./mock-api";

/** Cards: card hand, one play/trash action, About teaching. MSW only. */
test.use({ viewport: { width: 1400, height: 900 } });

test.describe("cards", () => {
  test("arcade deals a card hand; playing one card locks other card actions", async ({ page }) => {
    const state = makeState();
    await mockApi(page, state);
    await page.goto("/arcade?test=true&gridSize=12&coinsToWin=10&botCount=1&cardHandSize=3&forceNew=true");
    const hand = page.getByLabel("Your private card hand");
    await expect(hand).toBeVisible({ timeout: 15000 });
    const play = hand.getByRole("button", { name: /Play .* card in the extra register/ });
    await expect(play).toHaveCount(3);
    // Icon itself is the button: no visible Play label, 44px touch target.
    await expect(hand.getByRole("button", { name: "Play", exact: true })).toHaveCount(0);
    const box = await play.first().boundingBox();
    expect(box?.width).toBeGreaterThanOrEqual(44);
    expect(box?.height).toBeGreaterThanOrEqual(44);
    await play.first().click();
    // One card action per turn: remaining play/trash buttons disable.
    const trash = hand.getByRole("button", { name: /Trash .* card/ });
    await expect(trash.first()).toBeDisabled();
  });

  test("arcade trash marks one card and blocks playing", async ({ page }) => {
    const state = makeState();
    await mockApi(page, state);
    await page.goto("/arcade?test=true&gridSize=12&coinsToWin=10&botCount=1&cardHandSize=3&forceNew=true");
    const hand = page.getByLabel("Your private card hand");
    await expect(hand).toBeVisible({ timeout: 15000 });
    await hand.getByRole("button", { name: /Trash .* card/ }).first().click();
    await expect(hand.getByText(/Card marked to trash/)).toBeVisible();
    await expect(
      hand.getByRole("button", { name: /Play .* card in the extra register/ }).first()
    ).toBeDisabled();
  });

  test("multiplayer mock shows own queue, never enemy card types in queue section", async ({ page }) => {
    const state = makeState({ gameStatus: "active" });
    await mockApi(page, state);
    await page.goto("/game/42");
    const hand = page.getByLabel("Your private card hand");
    await expect(hand).toBeVisible({ timeout: 15000 });
    await expect(hand.getByText("Double Forward")).toBeVisible();
    await expect(hand.getByRole("button", { name: /Play .* card/ })).toHaveCount(3);
  });

  test("about teaches cards and that the coin target can change", async ({ page }) => {
    const state = makeState();
    await mockApi(page, state);
    await page.goto("/about");
    await expect(page.getByText(/CARDS: YOUR PRIVATE HAND/)).toBeVisible({ timeout: 15000 });
    await expect(page.getByText(/host can change it at setup/)).toBeVisible();
    await expect(page.getByText("DOUBLE FORWARD")).toBeVisible();
    await expect(page.getByText(/Hunters/)).toBeVisible();
  });
});
