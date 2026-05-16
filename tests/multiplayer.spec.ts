import { test, expect } from "@playwright/test";

test.describe("Multiplayer Game Flow", () => {
  test("should execute a turn with two players and verify playback", async ({ browser }) => {
    test.setTimeout(120000);

    // Create two isolated browser contexts
    const hostContext = await browser.newContext();
    const guestContext = await browser.newContext();
    const hostPage = await hostContext.newPage();
    const guestPage = await guestContext.newPage();

    const hostEmail = `host_${Date.now()}@test.com`;
    const guestEmail = `guest_${Date.now()}@test.com`;
    const hostUsername = `host${Date.now()}`;
    const guestUsername = `guest${Date.now()}`;
    const password = "Password123!";

    await test.step("Register Host", async () => {
        console.log("Registering Host...");
        await hostPage.goto("/register");
        await hostPage.getByLabel("Username").fill(hostUsername);
        await hostPage.getByLabel("Email Address").fill(hostEmail);
        await hostPage.getByLabel("Password").fill(password);
        await hostPage.getByRole("button", { name: "Sign Up" }).click();
        await expect(hostPage).toHaveURL("/lobby", { timeout: 20000 });
    });

    await test.step("Register Guest", async () => {
        console.log("Registering Guest...");
        await guestPage.goto("/register");
        await guestPage.getByLabel("Username").fill(guestUsername);
        await guestPage.getByLabel("Email Address").fill(guestEmail);
        await guestPage.getByLabel("Password").fill(password);
        await guestPage.getByRole("button", { name: "Sign Up" }).click();
        await expect(guestPage).toHaveURL("/lobby", { timeout: 20000 });
    });

    let gameId = "";
    let gameName = "";

    await test.step("Host Creates Game", async () => {
        console.log("Host creating match...");
        await hostPage.getByRole("button", { name: /Initialize Match/i }).click();
        await expect(hostPage).toHaveURL(/\/game\/\d+/, { timeout: 20000 });
        const url = hostPage.url();
        gameId = url.split("/").pop() || "";
        
        // Capture the thematic game name
        const nameLocator = hostPage.locator('.text-fuchsia-400.font-bold.uppercase.tracking-widest.text-lg');
        await expect(nameLocator).toBeVisible();
        gameName = await nameLocator.innerText();
        console.log(`Game created: ${gameId} "${gameName}"`);
    });

    await test.step("Guest Joins Game", async () => {
        console.log(`Guest joining game ${gameId} ("${gameName}") via Lobby...`);
        await guestPage.goto("/lobby");
        await guestPage.getByRole("button", { name: "Refresh List" }).click(); // Explicit refresh

        // Find the specific game card using the captured name
        const gameCard = guestPage.locator('div.bg-slate-900')
            .filter({ hasText: gameName })
            .filter({ has: guestPage.getByRole("button", { name: "JOIN" }) });
            
        await expect(gameCard).toBeVisible({ timeout: 15000 });
        
        console.log("Clicking JOIN button...");
        await gameCard.getByRole("button", { name: "JOIN" }).click();
        
        // Wait for navigation
        await expect(guestPage).toHaveURL(new RegExp(`/game/${gameId}`));

        // Wait for Host to see Guest in the lobby list (polling delay)
        console.log("Waiting for Host to detect Guest...");
        await expect(hostPage.getByText(guestUsername)).toBeVisible({ timeout: 15000 });

        console.log("Waiting for game start...");
        // Check if Host sees INITIALIZE BATTLE button
        const startBtn = hostPage.getByRole("button", { name: /INITIALIZE BATTLE/i });
        await expect(startBtn).toBeEnabled({ timeout: 20000 });
        await startBtn.click();

        // Wait for game start confirmation
        await expect(hostPage.getByText(/Tactical Planning/i)).toBeVisible({ timeout: 20000 });
        await expect(guestPage.getByText(/Tactical Planning/i)).toBeVisible({ timeout: 20000 });
    });

    await test.step("Program Moves", async () => {
        console.log("Programming moves...");
        // Each player must program exactly 7 moves
        for (let i = 0; i < 7; i++) {
            await hostPage.getByRole("button", { name: "MOVE" }).click();
        }
        for (let i = 0; i < 7; i++) {
            await guestPage.getByRole("button", { name: "MOVE" }).click();
        }

        console.log("Submitting Host moves...");
        await hostPage.getByRole("button", { name: "EXECUTE" }).click();
        await expect(hostPage.getByText(/COMMANDS LOCKED/i)).toBeVisible({ timeout: 10000 });

        console.log("Submitting Guest moves...");
        await guestPage.getByRole("button", { name: "EXECUTE" }).click();
    });

    await test.step("Execution and Playback", async () => {
        console.log("Waiting for Turn 2...");
        // Wait for Turn 2 to start (which implies execution finished)
        await expect(hostPage.getByText(/Turn 2/i)).toBeVisible({ timeout: 60000 });
        await expect(guestPage.getByText(/Turn 2/i)).toBeVisible({ timeout: 60000 });
        
        console.log("Multiplayer turn executed successfully!");
    });

    await test.step("Cleanup Users", async () => {
        const cleanupUser = async (page: any, label: string) => {
            console.log(`Cleaning up ${label}...`);
            const result = await page.evaluate(async () => {
                 const token = localStorage.getItem('authToken');
                 if (!token) return { ok: false, message: "No token" };
                 const res = await fetch('/.netlify/functions/test-delete-user', {
                     method: 'POST',
                     headers: { 'Authorization': `Bearer ${token}` }
                 });
                 return { ok: res.ok, msg: await res.text() };
            });
            if (result.ok) console.log(`${label} deleted.`);
            else console.error(`Failed to delete ${label}:`, result.msg);
        };

        // Host is likely still logged in or we can use their context
        await cleanupUser(hostPage, "Host");
        await cleanupUser(guestPage, "Guest");
    });
  });

  test("should play a full match with two players until one wins", async ({ browser }) => {
    test.setTimeout(180000); // 3 minutes

    const hostContext = await browser.newContext();
    const guestContext = await browser.newContext();
    const hostPage = await hostContext.newPage();
    const guestPage = await guestContext.newPage();

    const sessionId = Date.now();
    const hostUsername = `hwin${sessionId}`;
    const guestUsername = `gwin${sessionId}`;
    const password = "Password123!";

    // Register Both
    for (const [page, user] of [[hostPage, hostUsername], [guestPage, guestUsername]]) {
        await page.goto("/register");
        await page.getByLabel("Username").fill(user as string);
        await page.getByLabel("Email Address").fill(`${user}@test.com`);
        await page.getByLabel("Password").fill(password);
        await page.getByRole("button", { name: "Sign Up" }).click();
        await expect(page).toHaveURL("/lobby", { timeout: 20000 });
    }

    let gameId = "";
    let gameName = "";

    await test.step("Host Creates Small Game", async () => {
        // Use query params to configure the small board for the test
        await hostPage.goto("/lobby?gridSize=4&coinsToWin=1");
        await hostPage.getByRole("button", { name: /Initialize Match/i }).click();
        await expect(hostPage).toHaveURL(/\/game\/\d+/, { timeout: 20000 });
        gameId = hostPage.url().split("/").pop() || "";
        const nameLocator = hostPage.locator('.text-fuchsia-400.font-bold.uppercase.tracking-widest.text-lg');
        gameName = await nameLocator.innerText();
    });

    await test.step("Guest Joins and Host Starts", async () => {
        await guestPage.goto("/lobby");
        await guestPage.getByRole("button", { name: "Refresh List" }).click();
        const gameCard = guestPage.locator('div.bg-slate-900').filter({ hasText: gameName });
        await gameCard.getByRole("button", { name: "JOIN" }).click();
        await expect(guestPage).toHaveURL(new RegExp(`/game/${gameId}`));

        await expect(hostPage.getByText(guestUsername)).toBeVisible({ timeout: 15000 });
        await hostPage.getByRole("button", { name: /INITIALIZE BATTLE/i }).click();
        
        await expect(hostPage.getByText(/PHASE: PROGRAMMING/i)).toBeVisible({ timeout: 20000 });
        await expect(guestPage.getByText(/PHASE: PROGRAMMING/i)).toBeVisible({ timeout: 20000 });
    });

    await test.step("Host Moves to Win", async () => {
        // Player starts at (0,0) facing SOUTH. 
        // Small board (gridSize < 12) has coins at (1,1) and (2,2).
        // Host (Player 1) needs to move to (1,1).
        
        // Host: MOVE (0,1), LEFT (facing EAST), MOVE (1,1), STAY x4
        await hostPage.getByRole("button", { name: "MOVE" }).click();
        await hostPage.getByRole("button", { name: "LEFT" }).click();
        await hostPage.getByRole("button", { name: "MOVE" }).click();
        for(let i=0; i<4; i++) await hostPage.getByRole("button", { name: "STAY" }).click();

        // Guest: STAY x7
        for(let i=0; i<7; i++) await guestPage.getByRole("button", { name: "STAY" }).click();

        await hostPage.getByRole("button", { name: "EXECUTE" }).click();
        await guestPage.getByRole("button", { name: "EXECUTE" }).click();

        // Wait for win screen
        const winText = `${hostUsername} WINS!`;
        await expect(hostPage.getByText(winText, { exact: false })).toBeVisible({ timeout: 60000 });
        await expect(guestPage.getByText(winText, { exact: false })).toBeVisible({ timeout: 60000 });

        // Verify "CONTINUE" button exists (multiplayer version of Reboot)
        const continueBtn = hostPage.getByRole("button", { name: /CONTINUE/i });
        await expect(continueBtn).toBeVisible();
        await continueBtn.click();

        // Host should return to lobby
        await expect(hostPage).toHaveURL(/.*lobby/);
    });

    await test.step("Cleanup", async () => {
        for (const page of [hostPage, guestPage]) {
            await page.evaluate(async () => {
                 const token = localStorage.getItem('authToken');
                 await fetch('/.netlify/functions/test-delete-user', {
                     method: 'POST',
                     headers: { 'Authorization': `Bearer ${token}` }
                 });
            });
        }
    });
  });
});