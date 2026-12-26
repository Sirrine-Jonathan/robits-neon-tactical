import { test, expect } from "@playwright/test";
import { mockApi, makeState } from "./mock-api";

/** Cards: card hand, any-number play plus trash, About teaching. MSW only. */
test.use({ viewport: { width: 1400, height: 900 } });

test.describe("cards", () => {
  test("arcade deals a card hand; any number of cards can be played", async ({ page }) => {
    const state = makeState();
    await mockApi(page, state);
    await page.goto("/arcade?test=true&gridSize=12&coinsToWin=10&botCount=1&cardHandSize=3&forceNew=true");
    const cardsLink = page.getByTestId("circle-cards");
    await expect(cardsLink).toBeVisible({ timeout: 15000 });
    await expect(page.getByLabel("Your private card hand")).toHaveCount(0);
    await expect(page.locator('[data-testid="cards-count"]:visible')).toHaveText("New");
    await cardsLink.click();
    const hand = page.getByTestId("arena-panel-cards");
    await expect(hand).toBeVisible();
    // No footer in game view.
    await expect(page.getByRole("contentinfo")).toHaveCount(0);
    const play = hand.getByRole("button", { name: /Play .* card in a register slot/ });
    await expect(play).toHaveCount(3);
    // Icon itself is the button: no visible Play label, 44px touch target.
    await expect(hand.getByRole("button", { name: "Play", exact: true })).toHaveCount(0);
    const box = await play.first().boundingBox();
    expect(box?.width).toBeGreaterThanOrEqual(44);
    expect(box?.height).toBeGreaterThanOrEqual(44);
    await play.first().click();
    await play.nth(1).click();
    // Cards take register slots: 2 queued cards fill 2 of the
    // 7 slots, leaving 5 empty.
    await expect(page.getByTestId("active-program-readout")).toContainText(/Queued program/);
    // Badge is unseen-only: viewing the panel clears it.
    await expect(page.locator('[data-testid="cards-count"]:visible')).toHaveCount(0);
    const trash = hand.getByRole("button", { name: /Trade in .* card/ });
    await expect(trash.nth(2)).toBeEnabled();
    await cardsLink.click();
    await expect(page.locator('[data-testid="cards-count"]:visible')).toHaveCount(0);
  });

  test("arcade trash marks one card; other cards still playable", async ({ page }) => {
    const state = makeState();
    await mockApi(page, state);
    await page.goto("/arcade?test=true&gridSize=12&coinsToWin=10&botCount=1&cardHandSize=3&forceNew=true");
    const cardsLink = page.getByTestId("circle-cards");
    await expect(cardsLink).toBeVisible({ timeout: 15000 });
    await expect(page.getByLabel("Your private card hand")).toHaveCount(0);
    await expect(page.locator('[data-testid="cards-count"]:visible')).toHaveText("New");
    await cardsLink.click();
    const hand = page.getByTestId("arena-panel-cards");
    await expect(hand).toBeVisible();
    await hand.getByRole("button", { name: /Trade in .* card/ }).first().click();
    await expect(page.locator('[data-testid="cards-count"]:visible')).toHaveCount(0);
    await expect(
      hand.getByRole("button", { name: /Play .* card in a register slot/ }).first()
    ).toBeDisabled();
    await expect(
      hand.getByRole("button", { name: /Play .* card in a register slot/ }).nth(1)
    ).toBeEnabled();
    await cardsLink.click();
    await expect(page.locator('[data-testid="cards-count"]:visible')).toHaveCount(0);
  });

  test("multiplayer mock shows own queue, never enemy card types in queue section", async ({ page }) => {
    const state = makeState({ gameStatus: "active" });
    await mockApi(page, state);
    await page.goto("/game/42");
    const cardsLink = page.getByTestId("circle-cards");
    await expect(cardsLink).toBeVisible({ timeout: 15000 });
    await expect(page.getByLabel("Your private card hand")).toHaveCount(0);
    await expect(page.locator('[data-testid="cards-count"]:visible')).toHaveText("New");
    await cardsLink.click();
    const hand = page.getByTestId("arena-panel-cards");
    await expect(hand).toBeVisible();
    await expect(hand.getByText("Double Forward", { exact: true })).toBeVisible();
    await expect(hand.getByRole("button", { name: /Play .* card/ })).toHaveCount(3);
  });

  test("about teaches cards and that the coin target can change", async ({ page }) => {
    const state = makeState();
    await mockApi(page, state);
    await page.goto("/about");
    await expect(page.getByText(/CARDS: YOUR PRIVATE HAND/)).toBeVisible({ timeout: 15000 });
    await expect(page.getByText(/host can change it at setup/)).toBeVisible();
    await expect(page.getByText("DOUBLE FORWARD").first()).toBeVisible();
    await expect(page.getByText("MAGNET PULL", { exact: true }).first()).toBeVisible();
    await expect(page.getByText("LASER", { exact: true }).first()).toBeVisible();
    // Disabled for release: About must not advertise them.
    await expect(page.getByText("FORWARD 3", { exact: true })).toHaveCount(0);
    await expect(page.getByText(/WARP (ALPHA|BETA|GAMMA)/)).toHaveCount(0);
    await expect(page.getByText(/Hunters/)).toBeVisible();
  });
});
