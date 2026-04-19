import { test, expect } from "@playwright/test";

test.describe("Admin Management", () => {
  
  test.beforeEach(async ({ page }) => {
    page.on('console', msg => console.log('PAGE LOG:', msg.text()));
  });

  test("should not show admin link for standard users", async ({ page }) => {
    await page.route(url => url.pathname.includes('auth-sync'), async route => {
        await route.fulfill({
            status: 200,
            contentType: 'application/json',
            body: JSON.stringify({
                user: {
                    userId: "standard-user-123",
                    username: "StandardUser",
                    email: "std@example.com",
                    isPremiumUser: false
                }
            })
        });
    });

    await page.goto("/");
    
    await page.evaluate(() => {
        localStorage.setItem('authToken', 'mock-standard-token');
    });

    await page.reload({ waitUntil: 'networkidle' });

    // Verify Nav is visible and user name is present
    await expect(page.locator('nav')).toBeVisible({ timeout: 15000 });
    
    // 1. Verify we are logged in as standard user
    await expect(page.getByText("StandardUser")).toBeVisible({ timeout: 15000 });
    
    // 2. Verify ADMIN link is NOT visible in Nav
    const adminLink = page.getByRole("button", { name: "ADMIN" });
    await expect(adminLink).not.toBeVisible();

    // 3. Try to navigate to /admin directly
    await page.goto("/admin");
    await expect(page).not.toHaveURL(/\/admin/);
  });

  test("should show admin link and allow user management for Enirrisky", async ({ page }) => {
    await page.route(url => url.pathname.includes('auth-sync'), async route => {
        await route.fulfill({
            status: 200,
            contentType: 'application/json',
            body: JSON.stringify({
                user: {
                    userId: "admin-id-123",
                    username: "Enirrisky",
                    email: "admin@example.com",
                    isPremiumUser: true
                }
            })
        });
    });

    await page.route(url => url.pathname.includes('get-admin-stats'), async route => {
        await route.fulfill({
            status: 200,
            contentType: 'application/json',
            body: JSON.stringify({ totalUsers: 42 })
        });
    });

    await page.route(url => url.pathname.includes('get-defects'), async route => {
        await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([]) });
    });

    await page.route(url => url.pathname.includes('get-feedback'), async route => {
        await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([]) });
    });

    await page.route(url => url.pathname.includes('get-all-users'), async route => {
        await route.fulfill({
            status: 200,
            contentType: 'application/json',
            body: JSON.stringify({
                users: [
                    {
                        userId: "user-1",
                        username: "TestBot1",
                        email: "bot1@example.com",
                        isPremiumUser: false,
                        createdAt: new Date().toISOString()
                    },
                    {
                        userId: "admin-id-123",
                        username: "Enirrisky",
                        email: "admin@example.com",
                        isPremiumUser: true,
                        createdAt: new Date().toISOString()
                    }
                ]
            })
        });
    });

    await page.goto("/");
    
    await page.evaluate(() => {
        localStorage.setItem('authToken', 'mock-admin-token');
    });

    await page.reload({ waitUntil: 'networkidle' });

    // 1. Verify we are logged in as admin
    await expect(page.getByText("Enirrisky")).toBeVisible({ timeout: 15000 });

    // 2. Verify ADMIN link is visible
    const adminLink = page.getByRole("button", { name: "ADMIN" });
    await expect(adminLink).toBeVisible({ timeout: 10000 });

    // 3. Navigate to Admin Command
    await adminLink.click();
    await expect(page).toHaveURL(/\/admin/);
    await expect(page.getByText("Admin Command")).toBeVisible();
    await expect(page.getByText("TOTAL_USERS: 42")).toBeVisible();

    // 4. Switch to User Management tab
    const userTab = page.getByRole("button", { name: /User Management/ });
    await userTab.click();

    // 5. Verify user list
    await expect(page.getByText("TestBot1")).toBeVisible();
    await expect(page.getByText("Enirrisky")).toBeVisible();

    // 6. Test delete
    await page.route(url => url.pathname.includes('admin-delete-user'), async route => {
        await route.fulfill({
            status: 200,
            contentType: 'application/json',
            body: JSON.stringify({ message: "User deleted successfully" })
        });
    });

    page.on('dialog', async dialog => {
        await dialog.accept();
    });

    const deleteBtn = page.locator('tr').filter({ hasText: 'TestBot1' }).getByTitle('DELETE USER');
    await deleteBtn.click();

    // Verify user is removed from UI
    await expect(page.getByText("User TestBot1 deleted successfully")).toBeVisible();
    await expect(page.getByText("TestBot1")).not.toBeVisible();
  });
});
