import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { mockApi, makeState } from "./mock-api";
import { mockChallenge } from "../../src/mocks/handlers";

test.use({ viewport: { width: 1400, height: 900 } });

async function expectNoSeriousAxeViolations(page: any, label: string) {
  const results = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
    .analyze();
  const serious = results.violations.filter(
    (v: any) => v.impact === "critical" || v.impact === "serious"
  );
  const summary = serious
    .map((v: any) => `${label}: [${v.impact}] ${v.id} - ${v.help}`)
    .join("\n");
  expect(serious, summary).toEqual([]);
}

test.describe("challenge links", () => {
  test("arcade landing: board, target, bot label, axe, keyboard accept into a full turn", async ({ page }) => {
    const state = makeState();
    await mockApi(page, state);
    await page.goto("/challenge/MockChallenge1");
    await expect(page.getByRole("heading", { name: /Challenger challenges you/i })).toBeVisible({ timeout: 15000 });
    await expect(page.getByTestId("game-grid")).toBeVisible();
    await expect(page.getByText(/Target to beat:/i)).toBeVisible();
    await expect(page.getByText("BOT", { exact: true })).toBeVisible();
    await expectNoSeriousAxeViolations(page, "challenge landing");

    // Accept by keyboard only, then play a full turn by keyboard.
    await page.getByRole("button", { name: /Accept: beat 2 coins/i }).focus();
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/\/arcade\?challenge=MockChallenge1/, { timeout: 15000 });
    await expect(page.getByText(/Challenge target: beat 2 coins/i)).toBeVisible({ timeout: 15000 });
    await expect(page.getByTestId("game-grid")).toBeVisible();
    await page.getByTestId("circle-program").focus();
    await page.keyboard.press("Enter");
    await page.getByRole("button", { name: "FORWARD", exact: true }).focus();
    await page.keyboard.press("Enter");
    await page.getByRole("button", { name: "LOCK PROGRAM" }).focus();
    await page.keyboard.press("Enter");
    // Playback runs; skip it by keyboard and land on turn 2 programming.
    const skip = page.getByRole("button", { name: /Skip playback/i });
    await expect(skip).toBeVisible({ timeout: 15000 });
    await skip.focus();
    await page.keyboard.press("Enter");
    await expect(page.getByTestId("circle-program")).toBeVisible({ timeout: 30000 });
    expect(state.calls).toContain("accept-challenge");
  });

  test("logged-out recipient returns to the same challenge after login", async ({ page }) => {
    const state = makeState();
    await mockApi(page, state);
    await page.addInitScript(() => localStorage.removeItem("authToken"));
    await page.goto("/challenge/MockChallenge1");
    await expect(page.getByRole("link", { name: /Log in/i })).toHaveAttribute(
      "href",
      "/login?next=%2Fchallenge%2FMockChallenge1",
      { timeout: 15000 }
    );
    await expect(page.getByRole("link", { name: /Create account/i })).toHaveAttribute(
      "href",
      "/register?next=%2Fchallenge%2FMockChallenge1"
    );
  });

  test("arcade-only account is sent to unlock for a multiplayer challenge, with return", async ({ page }) => {
    const state = makeState({
      unlockGateEnabled: true,
      accountUnlocked: false,
      challenge: mockChallenge({
        kind: "multiplayer",
        targetGamePublicId: "ChallengeGame1",
        targetGameStatus: "waiting",
        seatsOpen: 1,
      }),
    });
    await mockApi(page, state);
    await page.goto("/challenge/MockChallenge1");
    await expect(page.getByRole("link", { name: /Unlock multiplayer/i })).toHaveAttribute(
      "href",
      "/unlock?next=%2Fchallenge%2FMockChallenge1",
      { timeout: 15000 }
    );
    await expect(page.getByRole("link", { name: /Play arcade instead/i })).toBeVisible();
  });

  test("unlocked recipient accepts a multiplayer challenge into the waiting match", async ({ page }) => {
    const state = makeState({
      gameStatus: "waiting",
      challenge: mockChallenge({
        kind: "multiplayer",
        targetGamePublicId: "ChallengeGame1",
        targetGameStatus: "waiting",
        seatsOpen: 1,
      }),
    });
    await mockApi(page, state);
    await page.goto("/challenge/MockChallenge1");
    await page.getByRole("button", { name: /Accept challenge/i }).click();
    await expect(page).toHaveURL(/\/game\/ChallengeGame1/, { timeout: 15000 });
    await expect(page.getByText(/GAME ROOM/i)).toBeVisible({ timeout: 15000 });
    expect(state.calls).toContain("accept-challenge");
  });

  for (const [label, challenge, text] of [
    ["expired", mockChallenge({ status: "expired", expiresAt: new Date(Date.now() - 1000).toISOString() }), /This challenge has expired/i],
    ["full", mockChallenge({ kind: "multiplayer", status: "accepted", seatsOpen: 0, targetGameStatus: "waiting" }), /That game is full/i],
    ["started", mockChallenge({ kind: "multiplayer", targetGameStatus: "active", seatsOpen: 0 }), /already started/i],
  ] as const) {
    test(`${label} challenge shows the result and a fresh game action`, async ({ page }) => {
      const state = makeState({ challenge });
      await mockApi(page, state);
      await page.goto("/challenge/MockChallenge1");
      await expect(page.getByText(text)).toBeVisible({ timeout: 15000 });
      await expect(page.getByText(/Final standings/i)).toBeVisible();
      await expect(page.getByRole("link", { name: /Start a fresh game/i })).toBeVisible();
      await expectNoSeriousAxeViolations(page, `challenge ${label}`);
    });
  }

  test("completed multiplayer results offer Challenge someone beside Play again", async ({ page }) => {
    const state = makeState({ gameStatus: "completed", playerCoins: 10, enemyCoins: 8, turnCount: 11 });
    await mockApi(page, state);
    await page.goto("/game/AbC123xYz9Qq");
    await expect(page.getByRole("heading", { name: "GAME COMPLETED" })).toBeVisible({ timeout: 15000 });
    await expect(page.getByRole("button", { name: "Play again", exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Challenge someone", exact: true }).click();
    await expect(page.getByRole("button", { name: /Copy challenge link/i })).toBeVisible({ timeout: 15000 });
    const urlField = page.getByLabel("Challenge link");
    await expect(urlField).toBeVisible();
    await expect(urlField).toHaveValue(/\/challenge\/MockChallenge1$/);
    await expect(urlField).toHaveAttribute("readonly", "");
    await expect(page.getByRole("button", { name: "Share", exact: true })).toBeVisible();
    expect(state.calls).toContain("create-challenge");
  });
});
