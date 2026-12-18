import { expect, test } from "@playwright/test";
import { makeState, mockApi } from "./mock-api";

/**
 * Account unlock (MSW): a locked new account keeps free arcade, is
 * routed from multiplayer to /unlock, and a single-use friend invite
 * code unlocks it. Gate-off behavior is covered by the rest of the
 * suite (default mock state has the gate off).
 */
test("locked account: lobby routes to unlock, invite code unlocks", async ({ page }) => {
  const state = makeState({ unlockGateEnabled: true, accountUnlocked: false });
  await mockApi(page, state);

  await page.goto("/lobby");
  await expect(page).toHaveURL(/\/unlock$/);
  await expect(
    page.getByRole("heading", { name: /unlock multiplayer for \$1\.99, one time/i })
  ).toBeVisible();
  await expect(page.getByText(/not a subscription/i)).toBeVisible();
  await expect(
    page.getByRole("button", { name: /unlock for \$1\.99 one time/i })
  ).toBeVisible();

  await page.getByLabel(/friend invite code/i).fill("ROBIT-ABCD-EFGH-JKMN");
  await page.getByRole("button", { name: /redeem/i }).click();
  await expect(page.getByRole("heading", { name: /account unlocked/i })).toBeVisible();
  expect(state.accountUnlocked).toBe(true);

  await page.getByRole("button", { name: /go to lobby/i }).click();
  await expect(page).toHaveURL(/\/lobby$/);
});

test("locked account: arcade stays free", async ({ page }) => {
  const state = makeState({ unlockGateEnabled: true, accountUnlocked: false });
  await mockApi(page, state);
  await page.goto("/arcade");
  await expect(page).toHaveURL(/\/arcade/);
  await expect(page.getByRole("heading", { name: /unlock multiplayer/i })).toHaveCount(0);
});
