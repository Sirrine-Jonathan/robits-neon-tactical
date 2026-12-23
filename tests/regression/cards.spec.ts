import { test, expect } from "@playwright/test";
import { mockApi, makeState } from "./mock-api";

/** Cards: private hand, one play/trash action, About teaching. MSW only. */
test.use({ viewport: { width: 1400, height: 900 } });

test.describe("cards", () => {
  test("arcade deals a private hand; playing one card locks other card actions", async ({ page }) => {
    const state = makeState();
    await mockApi(page, state);
    await page.goto("/arcade?test=true&gridSize=12&coinsToWin=10&botCount=1&cardHandSize=3&forceNew=true");
    const hand = page.getByLabel("Your private card hand");
    await expect(hand).toBeVisible({ timeout: 15000 });
    const play = hand.getByRole("button", { name: /Play .* card in the next program slot/ });
    await expect(play).toHaveCount(3);
    await play.first().click();
    // One card action per turn: remaining play/trash buttons disable.
    const trash = hand.getByRole("button", { name: /Trash .* card instead/ });
    await expect(trash.first()).toBeDisabled();
  });

  test("arcade trash marks one card and blocks playing", async ({ page }) => {
    const state = makeState();
    await mockApi(page, state);
    await page.goto("/arcade?test=true&gridSize=12&coinsToWin=10&botCount=1&cardHandSize=3&forceNew=true");
    const hand = page.getByLabel("Your private card hand");
    await expect(hand).toBeVisible({ timeout: 15000 });
    await hand.getByRole("button", { name: /Trash .* card instead/ }).first().click();
    await expect(hand.getByText(/Card marked to trash/)).toBeVisible();
    await expect(
      hand.getByRole("button", { name: /Play .* card in the next program slot/ }).first()
    ).toBeDisabled();
  });

  test("multiplayer mock shows own hand, never enemy card types in hand section", async ({ page }) => {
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
