import { test, expect } from "@playwright/test";
import { generateTestUsername, generateTestEmail, deleteTestUser } from "./test-utils";

test.describe("Notifications", () => {
  test("should be able to dismiss a notification", async ({ browser }) => {
    test.setTimeout(120000);

    const hostContext = await browser.newContext();
    const guestContext = await browser.newContext();
    const hostPage = await hostContext.newPage();
    const guestPage = await guestContext.newPage();

    const hostUsername = generateTestUsername("host_notif");
    const guestUsername = generateTestUsername("guest_notif");
    const password = "Password123!";

    // 1. Register Guest first so they exist in search
    await test.step("Register Guest", async () => {
        await guestPage.goto("/register");
        await guestPage.getByLabel("Username").fill(guestUsername);
        await guestPage.getByLabel("Email Address").fill(generateTestEmail("guest_notif"));
        await guestPage.getByLabel("Password").fill(password);
        await guestPage.getByRole("button", { name: "Sign Up" }).click();
        await expect(guestPage).toHaveURL(/.*lobby/, { timeout: 20000 });
    });

    // 2. Register Host and Create Game
    await test.step("Register Host and Create Game", async () => {
        await hostPage.goto("/register");
        await hostPage.getByLabel("Username").fill(hostUsername);
        await hostPage.getByLabel("Email Address").fill(generateTestEmail("host_notif"));
        await hostPage.getByLabel("Password").fill(password);
        await hostPage.getByRole("button", { name: "Sign Up" }).click();
        await expect(hostPage).toHaveURL(/.*lobby/, { timeout: 20000 });
        
        await hostPage.getByRole("button", { name: /Initialize Match/i }).click();
        await expect(hostPage).toHaveURL(/\/game\/\d+/, { timeout: 20000 });
    });

    // 3. Host Invites Guest
    await test.step("Host Invites Guest", async () => {
        await hostPage.waitForLoadState('networkidle');
        await hostPage.screenshot({ path: './test-results/host-page-before-search.png' });
        const searchInput = hostPage.getByPlaceholder(/Search operator callsign/i);
        await searchInput.waitFor({ state: 'visible', timeout: 30000 });
        console.log('Player search input is visible.');
        console.log('Attempting to fill search input...');
        await searchInput.fill(guestUsername);
        console.log('Search input filled.');

        // Wait for search result
        const inviteBtn = hostPage.getByRole("button", { name: "INVITE" });
        await expect(inviteBtn).toBeVisible({ timeout: 10000 });
        await inviteBtn.click();
        
        // Verify "SENT" appears
        await expect(hostPage.getByText("SENT")).toBeVisible({ timeout: 10000 });
    });

    // 4. Guest checks and dismisses notification
    await test.step("Guest Dismisses Notification", async () => {
        // Wait for notification to arrive (poll interval is 10s)
        const bellBtn = guestPage.locator('button:has(.lucide-bell)');
        
        // Wait for the red dot (unread indicator)
        const unreadIndicator = guestPage.locator('button:has(.lucide-bell) span.bg-rose-500');
        await expect(unreadIndicator).toBeVisible({ timeout: 20000 });
        
        // Open dropdown
        await bellBtn.click();
        
        // Verify notification content
        await expect(guestPage.getByText(/Mission Invite/i)).toBeVisible();
        await expect(guestPage.getByText(new RegExp(hostUsername))).toBeVisible();
        
        // Click dismiss (X) button
        const dismissBtn = guestPage.locator('button:has(.lucide-x)').first();
        await dismissBtn.click();
        
        // Verify notification is gone from UI
        await expect(guestPage.getByText(/Mission Invite/i)).not.toBeVisible();
        await expect(guestPage.getByText(/No new signals/i)).toBeVisible();
        
        // Refresh and check if it's still gone (verifies backend persistence)
        await guestPage.reload();
        await bellBtn.click();
        await expect(guestPage.getByText(/No new signals/i)).toBeVisible();
    });

    await deleteTestUser(hostPage, "host_notif");
    await deleteTestUser(guestPage, "guest_notif");
    await hostContext.close();
    await guestContext.close();
  });

  test("should be able to dismiss all notifications", async ({ browser }) => {
    test.setTimeout(120000);

    const hostContext = await browser.newContext();
    const guestContext = await browser.newContext();
    const hostPage = await hostContext.newPage();
    const guestPage = await guestContext.newPage();

    const hostUsername = generateTestUsername("host_read");
    const guestUsername = generateTestUsername("guest_read");
    const password = "Password123!";

    await guestPage.goto("/register");
    await guestPage.getByLabel("Username").fill(guestUsername);
    await guestPage.getByLabel("Email Address").fill(generateTestEmail("guest_read"));
    await guestPage.getByLabel("Password").fill(password);
    await guestPage.getByRole("button", { name: "Sign Up" }).click();
    await expect(guestPage).toHaveURL(/.*lobby/, { timeout: 20000 });

    await hostPage.goto("/register");
    await hostPage.getByLabel("Username").fill(hostUsername);
    await hostPage.getByLabel("Email Address").fill(generateTestEmail("host_read"));
    await hostPage.getByLabel("Password").fill(password);
    await hostPage.getByRole("button", { name: "Sign Up" }).click();
    await expect(hostPage).toHaveURL(/.*lobby/, { timeout: 20000 });
    
    await hostPage.getByRole("button", { name: /Initialize Match/i }).click();
    await expect(hostPage).toHaveURL(/\/game\/\d+/, { timeout: 20000 });

    await hostPage.waitForLoadState('networkidle');
    await hostPage.screenshot({ path: './test-results/host-page-before-search.png' });
    const searchInput = hostPage.getByPlaceholder(/Search operator callsign/i);
    await searchInput.waitFor({ state: 'visible', timeout: 30000 });
    console.log('Player search input is visible.');
    console.log('Attempting to fill search input...');
    await searchInput.fill(guestUsername);
    console.log('Search input filled.');
    const inviteBtn = hostPage.getByRole("button", { name: "INVITE" });
    await expect(inviteBtn).toBeVisible({ timeout: 10000 });
    await inviteBtn.click();
    
    const bellBtn = guestPage.locator('button:has(.lucide-bell)');
    const unreadIndicator = guestPage.locator('button:has(.lucide-bell) span.bg-rose-500');
    await expect(unreadIndicator).toBeVisible({ timeout: 20000 });
    
    await bellBtn.click();
    
    const dismissAllBtn = guestPage.getByRole("button", { name: /Dismiss All/i });
    await expect(dismissAllBtn).toBeVisible();
    await dismissAllBtn.click();
    
    // Verify unread indicator is gone
    await expect(unreadIndicator).not.toBeVisible();
    
    // Verify notifications are gone
    await expect(guestPage.getByText(/No new signals/i)).toBeVisible();

    await deleteTestUser(hostPage, "host_read");
    await deleteTestUser(guestPage, "guest_read");
    await hostContext.close();
    await guestContext.close();
  });
});
