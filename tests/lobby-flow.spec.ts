import { test, expect, type BrowserContext } from "@playwright/test";
import { generateTestUsername, generateTestEmail } from "./test-utils";

test.describe("Lobby and Game Room Flow", () => {
  test("should allow inspecting a game from the lobby, joining, and then leaving", async ({ browser }) => {
    test.setTimeout(120000);

    const contexts: BrowserContext[] = [];
    try {
      // Setup host and guest users
      const hostContext = await browser.newContext();
      contexts.push(hostContext);
      const guestContext = await browser.newContext();
      contexts.push(guestContext);
      const hostPage = await hostContext.newPage();
      const guestPage = await guestContext.newPage();

      const hostUsername = generateTestUsername("host_flow");
      const guestUsername = generateTestUsername("guest_flow");
      const password = "Password123!";

      await test.step("Register Host", async () => {
          await hostPage.goto("/register");
          await hostPage.getByLabel("Username").fill(hostUsername);
          await hostPage.getByLabel("Email Address").fill(generateTestEmail("host_flow"));
          await hostPage.getByLabel("Password").fill(password);
          await hostPage.getByRole("button", { name: "Sign Up" }).click();
          await expect(hostPage).toHaveURL(/.*lobby/, { timeout: 20000 });
      });

      await test.step("Register Guest", async () => {
          await guestPage.goto("/register");
          await guestPage.getByLabel("Username").fill(guestUsername);
          await guestPage.getByLabel("Email Address").fill(generateTestEmail("guest_flow"));
          await guestPage.getByLabel("Password").fill(password);
          await guestPage.getByRole("button", { name: "Sign Up" }).click();
          await expect(guestPage).toHaveURL(/.*lobby/, { timeout: 20000 });
      });

      let gameId = "";
      let gameName = "";

      await test.step("Host Creates Game", async () => {
          await hostPage.waitForLoadState('networkidle');
          console.log('Host Page HTML before Initialize Match:', await hostPage.content());
          const initializeMatchButton = hostPage.getByRole("button", { name: /Initialize Match/i });
          await initializeMatchButton.waitFor({ state: 'visible', timeout: 30000 });
          await expect(initializeMatchButton).toBeEnabled({ timeout: 30000 });
          console.log('Initialize Match button is visible and enabled.');
          await initializeMatchButton.click();
          await expect(hostPage).toHaveURL(/\/game\/\d+/, { timeout: 20000 });
          const url = hostPage.url();
          gameId = url.split("/").pop() || "";
          const nameLocator = hostPage.locator('.text-fuchsia-400.font-bold.uppercase');
          await expect(nameLocator).toBeVisible();
          gameName = await nameLocator.innerText();
          // Go back to lobby to let guest inspect
          await hostPage.goto("/lobby");
      });

      await test.step("Guest Inspects Game", async () => {
          await guestPage.goto("/lobby");
          await guestPage.getByRole("button", { name: "Refresh List" }).click();

          // Find the game title link and click it
          const gameLink = guestPage.getByRole('link', { name: new RegExp(gameName, 'i') });
          await expect(gameLink).toBeVisible({ timeout: 15000 });
          await gameLink.click();

          await expect(guestPage).toHaveURL(new RegExp(`/game/${gameId}`));

          // Verify we are in the public/inspection view
          await expect(guestPage.getByText("MISSION DETAILS")).toBeVisible();
          await expect(guestPage.getByText(hostUsername)).toBeVisible();
          await expect(guestPage.getByRole("button", { name: "JOIN MATCH" })).toBeVisible();
      });

      await test.step("Guest Joins Game from Inspection View", async () => {
          await guestPage.getByRole("button", { name: "JOIN MATCH" }).click();

          // After joining, the page reloads and we should be in the actual match room
          await expect(guestPage.getByText("MATCH ROOM")).toBeVisible({ timeout: 20000 });
          await expect(guestPage.getByText(guestUsername)).toBeVisible();
          await expect(guestPage.getByRole("button", { name: "Leave Game" })).toBeVisible();
      });

      await test.step("Guest Leaves Game", async () => {
          await guestPage.getByRole("button", { name: "Leave Game" }).click();

          // After leaving, should be redirected to lobby
          await expect(guestPage).toHaveURL(/.*lobby/, { timeout: 20000 });

          // Verify the game is back in the "Open Signals" list for the guest
          await guestPage.getByRole("button", { name: "Refresh List" }).click();
          const gameCard = guestPage.locator('div.bg-slate-900').filter({ hasText: gameName });
          await expect(gameCard).toBeVisible();
      });
    } finally {
      // Attempt every close, including when setup or one close fails.
      const results = await Promise.allSettled(contexts.map(context => context.close()));
      const failure = results.find(result => result.status === "rejected");
      if (failure?.status === "rejected") throw failure.reason;
    }
  });
});
