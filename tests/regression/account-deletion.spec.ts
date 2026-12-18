import { expect, test } from "@playwright/test";
import { makeState, mockApi } from "./mock-api";

/**
 * Self-service account deletion (MSW): Profile settings danger zone
 * requires the exact callsign, then deletes and signs out to home.
 */
test("delete account: typed callsign gates the button, then signs out", async ({ page }) => {
  const state = makeState();
  await mockApi(page, state);

  await page.goto("/profile?settings=1");
  await expect(page.getByRole("heading", { name: /danger zone/i })).toBeVisible();
  await expect(page.getByText(/not refunded automatically/i)).toBeVisible();

  const button = page.getByRole("button", { name: /delete my account/i });
  await expect(button).toBeDisabled();

  await page.getByLabel(/type your callsign/i).fill("mockrobot");
  await expect(button).toBeDisabled();

  await page.getByLabel(/type your callsign/i).fill("MockRobot");
  await expect(button).toBeEnabled();
  await button.click();

  await expect(page).toHaveURL(/\/(login)?$/);
  expect(state.accountDeleted).toBe(true);
  expect(state.calls).toContain("delete-account");
});
