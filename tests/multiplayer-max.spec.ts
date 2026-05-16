import { test, expect } from "@playwright/test";

// Number of players to test (testing > 4 to avoid auth rate limits while proving multi-player scaling)
const TEST_PLAYER_COUNT = 5;

test.describe("Max Multiplayer Game Flow", () => {
  test(`should execute a turn with ${TEST_PLAYER_COUNT} players and verify playback`, async ({ browser }) => {
    test.setTimeout(300000); // 5 minutes for a full game flow

    // Create isolated browser contexts for each player
    const contexts = await Promise.all(
      Array.from({ length: TEST_PLAYER_COUNT }).map(() => browser.newContext())
    );
    const pages = await Promise.all(contexts.map(c => c.newPage()));

    // Capture console errors for debugging if something goes wrong
    pages.forEach((p, idx) => {
        p.on("console", msg => {
            if (msg.type() === "error") console.error(`[Player ${idx}] Browser Error: ${msg.text()}`);
        });
    });

    const hostPage = pages[0];
    const guestPages = pages.slice(1);

    const sessionId = Date.now();
    const password = "Password123!";

    await test.step(`Register ${TEST_PLAYER_COUNT} Players`, async () => {
        console.log(`Registering ${TEST_PLAYER_COUNT} players sequentially to avoid rate limits...`);
        
        for (let index = 0; index < pages.length; index++) {
            const page = pages[index];
            const isHost = index === 0;
            const username = isHost ? `hostmax${sessionId}` : `guestmax${sessionId}_${index}`;
            const email = isHost ? `hostmax_${sessionId}@test.com` : `guestmax_${sessionId}_${index}@test.com`;

            await page.goto("/register");
            await page.getByLabel("Username").fill(username);
            await page.getByLabel("Email Address").fill(email);
            await page.getByLabel("Password").fill(password);
            await page.getByRole("button", { name: "Sign Up" }).click();
            await expect(page).toHaveURL(/.*lobby/, { timeout: 30000 });
            
            // Add a larger delay between registrations to avoid strict Auth API rate limits
            await page.waitForTimeout(3000);
        }
        console.log("All players registered and in lobby.");
    });

    let gameId = "";
    let gameName = "";

    await test.step("Host Creates Game", async () => {
        console.log("Host creating match...");
        await hostPage.getByRole("button", { name: /Initialize Match/i }).click();
        await expect(hostPage).toHaveURL(/\/game\/\d+/, { timeout: 20000 });
        const url = hostPage.url();
        gameId = url.split("/").pop() || "";
        
        const nameLocator = hostPage.locator('.text-fuchsia-400.font-bold.uppercase.tracking-widest.text-lg');
        await expect(nameLocator).toBeVisible();
        gameName = await nameLocator.innerText();
        console.log(`Game created: ID ${gameId}, Name "${gameName}"`);
    });

    await test.step(`All ${TEST_PLAYER_COUNT - 1} Guests Join Game`, async () => {
        console.log("Guests joining game...");
        
        // Have guests join concurrently but slightly staggered to avoid race conditions
        await Promise.all(guestPages.map(async (guestPage, index) => {
            // Stagger slightly
            await guestPage.waitForTimeout(index * 500);

            await guestPage.goto("/lobby");
            await guestPage.getByRole("button", { name: "Refresh List" }).click();

            const gameCard = guestPage.locator('div.bg-slate-900')
                .filter({ hasText: gameName })
                .filter({ has: guestPage.getByRole("button", { name: "JOIN" }) });
                
            await expect(gameCard).toBeVisible({ timeout: 25000 });
            await gameCard.getByRole("button", { name: "JOIN" }).click();
            
            // Wait for it to enter the match room
            await expect(guestPage).toHaveURL(new RegExp(`/game/${gameId}`), { timeout: 20000 });
        }));
        console.log("All guests have entered the match room.");
    });

    await test.step("Host Verifies Lobby and Starts Game", async () => {
        console.log("Waiting for Host to detect all Guests...");
        // Wait for all guest usernames to appear in the Host's lobby list
        for (let i = 1; i < TEST_PLAYER_COUNT; i++) {
            const guestUsername = `guestmax${sessionId}_${i}`;
            await expect(hostPage.getByText(guestUsername)).toBeVisible({ timeout: 30000 });
        }
        console.log("All players detected by host.");

        console.log("Host starting game...");
        const startBtn = hostPage.getByRole("button", { name: /INITIALIZE BATTLE/i });
        await expect(startBtn).toBeEnabled({ timeout: 20000 });
        await startBtn.click();

        // Wait for game start confirmation on all pages
        await Promise.all(pages.map(async (page) => {
            await expect(page.getByText(/PHASE:/i)).toBeVisible({ timeout: 45000 });
        }));
        console.log("Game started on all clients.");
    });

    await test.step("Program Moves for All Players", async () => {
        console.log("Programming moves for all players...");
        
        await Promise.all(pages.map(async (page) => {
            // Wait for programming phase explicitly
            await expect(page.getByText(/PROGRAMMING/i)).toBeVisible({ timeout: 30000 });
            
            const moveButton = page.getByRole("button", { name: "MOVE", exact: true }); 
            await expect(moveButton).toBeVisible();
            for (let i = 0; i < 7; i++) {
                await moveButton.click();
            }
            
            const executeButton = page.getByRole("button", { name: "EXECUTE", exact: true });
            await expect(executeButton).toBeEnabled();
            await executeButton.click({ force: true });
        }));
        console.log("All moves submitted.");
    });

    await test.step("Execution and Playback Synchronization", async () => {
        console.log("Waiting for Turn 2 for all players...");
        
        // Wait for all 10 browsers to independently animate and process the state to Turn 2
        await Promise.all(pages.map(async (page) => {
            await expect(page.getByText(/TURN: 2/i)).toBeVisible({ timeout: 90000 });
        }));
        
        console.log("Max multiplayer turn executed successfully!");
    });

    await test.step("Cleanup Users", async () => {
        console.log("Cleaning up all users...");
        await Promise.all(pages.map(async (page, index) => {
            const result = await page.evaluate(async () => {
                 const token = localStorage.getItem('authToken');
                 if (!token) return { ok: false, message: "No token" };
                 const res = await fetch('/.netlify/functions/test-delete-user', {
                     method: 'POST',
                     headers: { 'Authorization': `Bearer ${token}` }
                 });
                 return { ok: res.ok, msg: await res.text() };
            });
            if (!result.ok) {
                console.error(`Failed to delete user ${index}:`, result.msg);
            }
        }));
        console.log("Cleanup complete.");
    });
  });
});