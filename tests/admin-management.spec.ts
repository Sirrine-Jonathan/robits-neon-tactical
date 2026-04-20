import { test, expect } from "@playwright/test";

test.describe("Admin Management", () => {
  
  test.beforeEach(async ({ page }) => {
    page.on('console', msg => console.log('PAGE LOG:', msg.text()));
  });

  test("should not show admin link for standard users", async ({ page }) => {
    await page.route("**/*", async route => {
        const url = route.request().url();
        if (url.includes('auth-sync')) {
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
        } else if (url.includes('get-singleplayer-game')) {
            const exists = url.includes('checkOnly=true');
            await route.fulfill({
                status: 200,
                contentType: 'application/json',
                body: JSON.stringify(exists ? { exists: true, gameId: 1, turn: 1, botCount: 0, botStats: [] } : { gameId: 1 })
            });
        } else if (url.includes('get-game-state')) {
            await route.fulfill({
                status: 200,
                contentType: 'application/json',
                body: JSON.stringify({
                    gameState: {
                        gridSize: 12,
                        turn: "PLAYER",
                        phase: "PROGRAMMING",
                        isThinking: false,
                        walls: [],
                        coins: [],
                        hazards: [],
                        turnCount: 1,
                        playerRobot: {
                            id: "player-standard-user-123",
                            team: "PLAYER",
                            name: "StandardUser",
                            position: { x: 0, y: 0 },
                            facing: "SOUTH",
                            coins: 0,
                            currentHp: 100,
                            maxHp: 100,
                            color: "cyan",
                            skipCommandFlag: false,
                        },
                        enemies: [],
                    },
                    gameName: "Test Arcade",
                    gameStatus: "active"
                })
            });
        } else {
            await route.continue();
        }
    });

    await page.addInitScript(() => {
        localStorage.setItem('authToken', 'mock-standard-token');
    });

    await page.goto("/");
    await page.waitForLoadState('networkidle');

    // Verify Nav is visible and user name is present
    await expect(page.locator('nav')).toBeVisible({ timeout: 15000 });
    
    // 1. Verify we are logged in as standard user
    await expect(page.getByText("StandardUser")).toBeVisible({ timeout: 15000 });
    
    // 2. Verify ADMIN link is NOT visible in Nav
    const adminLink = page.locator('nav').getByRole("button", { name: "ADMIN", exact: true });
    await expect(adminLink).not.toBeVisible();

    // 3. Try to navigate to /admin directly
    await page.goto("/admin");
    await expect(page).not.toHaveURL(/\/admin/);
  });

  test("should show admin link and allow user management for Enirrisky", async ({ page }) => {
    let mockUsers = [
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
    ];

    await page.route("**/*", async route => {
        const url = route.request().url();
        if (url.includes('auth-sync')) {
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
        } else if (url.includes('get-singleplayer-game')) {
            const exists = url.includes('checkOnly=true');
            await route.fulfill({
                status: 200,
                contentType: 'application/json',
                body: JSON.stringify(exists ? { exists: true, gameId: 1, turn: 1, botCount: 0, botStats: [] } : { gameId: 1 })
            });
        } else if (url.includes('get-game-state')) {
            await route.fulfill({
                status: 200,
                contentType: 'application/json',
                body: JSON.stringify({
                    gameState: {
                        gridSize: 12,
                        turn: "PLAYER",
                        phase: "PROGRAMMING",
                        isThinking: false,
                        walls: [],
                        coins: [],
                        hazards: [],
                        turnCount: 1,
                        playerRobot: {
                            id: "player-admin-id-123",
                            team: "PLAYER",
                            name: "Enirrisky",
                            position: { x: 0, y: 0 },
                            facing: "SOUTH",
                            coins: 0,
                            currentHp: 100,
                            maxHp: 100,
                            color: "cyan",
                            skipCommandFlag: false,
                        },
                        enemies: [],
                    },
                    gameName: "Test Arcade",
                    gameStatus: "active"
                })
            });
        } else if (url.includes('get-admin-stats')) {
            await route.fulfill({
                status: 200,
                contentType: 'application/json',
                body: JSON.stringify({ totalUsers: mockUsers.length })
            });
        } else if (url.includes('get-defects')) {
             await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([]) });
        } else if (url.includes('get-feedback')) {
             await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([]) });
        } else if (url.includes('get-all-users')) {
            await route.fulfill({
                status: 200,
                contentType: 'application/json',
                body: JSON.stringify({ users: mockUsers })
            });
        } else if (url.includes('admin-delete-user')) {
            const { targetUserId } = route.request().postDataJSON();
            mockUsers = mockUsers.filter(u => u.userId !== targetUserId);
            await route.fulfill({
                status: 200,
                contentType: 'application/json',
                body: JSON.stringify({ message: "User deleted successfully" })
            });
        } else {
            await route.continue();
        }
    });

    await page.addInitScript(() => {
        localStorage.setItem('authToken', 'mock-admin-token');
    });

    await page.goto("/");
    await page.waitForLoadState('networkidle');

    // 1. Verify we are logged in as admin
    await expect(page.locator('nav').getByText("Enirrisky")).toBeVisible({ timeout: 15000 });

    // 2. Verify ADMIN link is visible in Nav
    const adminLink = page.locator('nav').getByRole("button", { name: "ADMIN", exact: true });
    await expect(adminLink).toBeVisible({ timeout: 10000 });

    // 3. Navigate to Admin Command
    await adminLink.click();
    await expect(page).toHaveURL(/\/admin/);
    await expect(page.getByText("Admin Command")).toBeVisible();
    await expect(page.getByText(/TOTAL_USERS: \d+/)).toBeVisible();

    // 4. Switch to User Management tab
    const userTab = page.getByRole("button", { name: /User Management/ });
    await userTab.click();

    // 5. Verify user list
    await expect(page.locator('tbody').getByText("TestBot1", { exact: true })).toBeVisible();
    await expect(page.locator('tbody').getByText("Enirrisky", { exact: true })).toBeVisible();

    // 6. Test delete
    page.on('dialog', async dialog => {
        await dialog.accept();
    });

    const deleteBtn = page.locator('tr').filter({ hasText: 'TestBot1' }).getByTitle('DELETE USER');
    await deleteBtn.click();

    // Verify user is removed from UI
    await expect(page.getByText("User TestBot1 deleted successfully")).toBeVisible();
    await expect(page.locator('tbody').getByText("TestBot1", { exact: true })).not.toBeVisible();
  });
});
