import { test, expect } from "@playwright/test";
import { mockApi, makeState, openGame } from "./mock-api";

/**
 * Regression suite (MSW-mocked API, no DB, never touches production).
 * Run locally with: npm run test:e2e:regression
 * Each test guards a behavior that previously required a manual
 * refresh or leaked across game modes. Poll intervals in the app are
 * 3-5s, so web-first assertions get generous timeouts instead of sleeps.
 */

test.use({ viewport: { width: 1400, height: 900 } });

test.describe("exit match options", () => {
  test("arcade exits directly and offers Continue", async ({ page }) => {
    const state = makeState();
    await mockApi(page, state);
    await page.goto("/arcade?test=true&gridSize=4&coinsToWin=2&botCount=1");

    await page.getByTestId("circle-settings").click();
    await page.getByRole("button", { name: /EXIT TO MENU/i }).click();
    await expect(page.getByRole("button", { name: "Save & Exit" })).toHaveCount(0);
    await expect(page).not.toHaveURL(/\/arcade/, { timeout: 15000 });
    await expect(page.getByText(/Continue Your Arcade Game/i)).toBeVisible({ timeout: 15000 });
  });

  test("multiplayer never offers Save & Exit and exits to the lobby", async ({ page }) => {
    const state = makeState({ gameStatus: "active" });
    await mockApi(page, state);
    await page.goto("/game/42");

    await page.getByTestId("circle-settings").click();
    const exit = page.getByRole("button", { name: /EXIT TO MENU/i });
    await expect(exit).toBeVisible({ timeout: 15000 });
    await expect(page.getByRole("button", { name: /Save & Exit/i })).toHaveCount(0);

    await exit.click();
    await expect(page).toHaveURL(/\/lobby/, { timeout: 15000 });
    await expect(page.getByRole("button", { name: /Save & Exit/i })).toHaveCount(0);
  });
});

test.describe("lobby live updates", () => {
  test("new joinable games appear without a manual refresh", async ({ page }) => {
    const state = makeState();
    await mockApi(page, state);
    await page.goto("/lobby");

    await expect(page.getByText("No open games")).toBeVisible({ timeout: 15000 });

    // A game created by someone else shows up on the next poll.
    state.availableGames = [openGame()];
    await expect(page.getByText("Regression Game")).toBeVisible({ timeout: 15000 });
  });

  test("joining a game confirms and lands in the game room without refresh", async ({ page }) => {
    const state = makeState({ availableGames: [openGame()] });
    await mockApi(page, state);
    await page.goto("/lobby");

    await expect(page.getByText("Regression Game")).toBeVisible({ timeout: 15000 });
    await page.getByRole("button", { name: "JOIN", exact: true }).click();

    await expect(page.getByText("Joined game successfully.")).toBeVisible({ timeout: 15000 });
    await expect(page).toHaveURL(/\/game\/42/);
    await expect(page.getByText("GAME ROOM")).toBeVisible({ timeout: 15000 });
    expect(state.calls).toContain("join-game");
  });
});

test.describe("notifications and invites", () => {
  test("invite arrives by polling, Accept & Join joins in place", async ({ page }) => {
    const state = makeState();
    await mockApi(page, state);
    await page.goto("/lobby");
    await expect(page.getByRole("heading", { name: "LOBBY" })).toBeVisible({ timeout: 15000 });
    // Wait for the first notifications fetch to land: anything in
    // that first response is treated as backlog and never toasts,
    // so setting the invite before it lands races the toast away.
    await expect.poll(() => state.calls, { timeout: 15000 }).toContain("get-notifications");

    state.notifications = [
      {
        id: 1,
        userId: 1,
        type: "invite",
        title: "Mission Invite",
        message: "HostBot invited you to Regression Game",
        payload: JSON.stringify({ gameId: 42 }),
        createdAt: new Date().toISOString(),
      },
    ];

    // Arrival toast + unread badge, no refresh.
    // Notifications poll every 5s and the toast is transient;
    // under load 15s can elapse before the first poll lands.
    await expect(page.getByText("Mission Invite")).toBeVisible({ timeout: 30000 });
    await expect(page.getByRole("button", { name: "Notifications, 1 unread" })).toBeVisible();

    // Open the bell (only icon button in the nav with a badge count).
    await page.locator("button:has(svg.lucide-bell)").first().click();
    await page.getByRole("button", { name: /Accept & Join/i }).click();

    await expect(page.getByText("Invite accepted. You joined the game.")).toBeVisible({ timeout: 15000 });
    await expect(page).toHaveURL(/\/game\/42/);
    await expect(page.getByText("GAME ROOM")).toBeVisible({ timeout: 15000 });
  });
});

test.describe("game room live updates", () => {
  test("new player arrival and game start are visible without refresh", async ({ page }) => {
    const state = makeState({ gameStatus: "waiting", enemyNames: ["HostBot"] });
    await mockApi(page, state);
    await page.goto("/game/42");

    await expect(page.getByText("GAME ROOM")).toBeVisible({ timeout: 15000 });
    await expect(page.getByText("HostBot")).toBeVisible();

    // Another operator joins; the waiting room updates on its poll.
    state.enemyNames = ["HostBot", "GuestBot"];
    await expect(page.getByText("GuestBot joined the game.")).toBeVisible({ timeout: 15000 });
    await expect(page.getByText("GuestBot", { exact: true })).toBeVisible();

    // Host starts; waiting player transitions with a toast, no refresh.
    state.gameStatus = "active";
    await expect(page.getByText("Battle started!")).toBeVisible({ timeout: 15000 });
    await expect(page.getByText("GAME ROOM")).toHaveCount(0);
  });
});
test.describe("join failure and invite sending", () => {
  test("failed join toasts the error and stays in the lobby", async ({ page }) => {
    const state = makeState({ availableGames: [openGame()], joinShouldFail: true });
    await mockApi(page, state);
    await page.goto("/lobby");

    await expect(page.getByText("Regression Game")).toBeVisible({ timeout: 15000 });
    await page.getByRole("button", { name: "JOIN", exact: true }).click();

    // Error surfaces as both a toast and an inline lobby banner.
    await expect(
      page.getByRole("region", { name: /Notifications/ }).getByText("Game is full")
    ).toBeVisible({ timeout: 15000 });
    await expect(page).toHaveURL(/\/lobby/);
  });

  test("sending an invite confirms and marks it sent without refresh", async ({ page }) => {
    const state = makeState({
      gameStatus: "waiting",
      searchUsers: [{ userId: 7, username: "GuestBot" }],
    });
    await mockApi(page, state);
    await page.goto("/game/42");

    await expect(page.getByText("GAME ROOM")).toBeVisible({ timeout: 15000 });
    await page.getByPlaceholder("Search operator callsign...").fill("Guest");
    await page.getByRole("button", { name: "INVITE", exact: true }).click();

    await expect(page.getByText("Invite sent to GuestBot")).toBeVisible({ timeout: 15000 });
    await expect(page.getByText("Invited: GuestBot")).toBeVisible({ timeout: 15000 });
    expect(state.calls).toContain("invite-player");
  });
});

test.describe("active games detail", () => {
  test("my active game shows turn, players, coins, locked-in donut and time left", async ({ page }) => {
    const state = makeState({
      myGames: [
        {
          gameId: 42,
          name: "Regression Game",
          status: "active",
          currentTurn: 3,
          playersCount: 2,
          hostName: "HostBot",
          createdAt: new Date().toISOString(),
          lastTurnAt: new Date().toISOString(),
          players: [
            { username: "HostBot", coins: 4, hasLockedMoves: true },
            { username: "MockRobot", coins: 2, hasLockedMoves: false, isYou: true },
          ],
          lockedCount: 1,
          turnDeadlineAt: new Date(Date.now() + 5.5 * 3600_000).toISOString(),
        },
      ],
    });
    await mockApi(page, state);
    await page.goto("/lobby");

    await expect(page.getByText("Your Active Games")).toBeVisible({ timeout: 15000 });
    await expect(page.getByText("Turn 3")).toBeVisible();
    await expect(page.getByRole("list").getByText("HostBot", { exact: true })).toBeVisible();
    await expect(page.getByRole("list").getByText("MockRobot", { exact: true })).toBeVisible();
    await expect(page.getByText("(you)", { exact: true })).toBeVisible();
    await expect(page.getByText("Locked in")).toBeVisible();
    await expect(page.getByText("Programming")).toBeVisible();
    await expect(page.getByTestId("locked-in-donut")).toBeVisible();
    await expect(page.getByText("50%")).toBeVisible();
    await expect(page.getByText(/left to lock in/)).toBeVisible();
    await expect(page.getByText("Waiting on your program")).toBeVisible();
  });
});

test.describe("lock program and grid stability", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

  test("program on top, four circle buttons at bottom, grid constant into playback", async ({ page }) => {
    const state = makeState();
    await mockApi(page, state);
    await page.goto("/arcade?test=true&gridSize=4&coinsToWin=2&botCount=1");

    const grid = page.getByTestId("game-grid");
    await expect(grid).toBeVisible({ timeout: 15000 });
    await page.waitForTimeout(3200); // intro zoom settles
    const programmingBox = await grid.boundingBox();
    expect(programmingBox).not.toBeNull();
    expect(programmingBox!.width).toBeGreaterThan(340);

    // Active program strip at the top, above the board.
    const strip = page.getByTestId("active-program");
    const stripBox = await strip.boundingBox();
    expect(stripBox).not.toBeNull();
    expect(stripBox!.y + stripBox!.height).toBeLessThanOrEqual(programmingBox!.y + 40);
    // Slots only, full width, no other text in the strip.
    await expect(page.getByTestId("turn-phase")).toHaveCount(0);
    expect(stripBox!.width).toBeGreaterThanOrEqual(388);

    // Four circle buttons at the bottom, in order.
    const bar = page.getByTestId("circle-bar");
    const barBox = await bar.boundingBox();
    expect(barBox).not.toBeNull();
    expect(barBox!.y + barBox!.height).toBeGreaterThan(800);
    const order = await bar.locator("button").evaluateAll((els) =>
      els.map((el) => el.getAttribute("data-testid"))
    );
    expect(order).toEqual(["circle-settings", "circle-players", "circle-program", "circle-cards"]);
    for (const id of order) {
      const box = await page.getByTestId(id!).boundingBox();
      expect(box!.width).toBeGreaterThanOrEqual(52);
      expect(Math.abs(box!.width - box!.height)).toBeLessThan(2);
    }

    // Board first; Program circle opens its fullscreen panel.
    await expect(page.getByTestId("circle-program")).toHaveAttribute("aria-expanded", "false");
    await page.getByTestId("circle-program").tap();
    const programPanel = page.getByTestId("arena-panel-program");
    await expect(programPanel).toBeVisible();
    const panelBox = (await programPanel.boundingBox())!;
    expect(panelBox.width).toBeGreaterThanOrEqual(390);
    expect(panelBox.height).toBeLessThan(844);
    await expect(page.getByTestId("panel-back")).toHaveCount(0);
    await expect(page.getByTestId("circle-program")).toHaveAttribute("aria-label", "Close program panel");
    await page.getByTestId("circle-program").tap();
    await expect(programPanel).toBeHidden();
    await expect(page.getByTestId("circle-program")).toBeFocused();

    // Players circle opens the players fullscreen panel.
    await page.getByTestId("circle-players").tap();
    await expect(page.getByTestId("arena-panel-players")).toBeVisible();
    await expect(page.getByText("Tie for 1st")).toBeVisible();
    await expect(page.getByTestId("arena-panel-program")).toBeHidden();
    await page.getByTestId("circle-players").tap();
    await expect(page.getByTestId("arena-panel-players")).toBeHidden();
    await expect(page.getByTestId("circle-players")).toBeFocused();

    // Settings circle houses auto-skip, sound, game info, exit.
    await page.getByTestId("circle-settings").tap();
    await expect(page.getByTestId("arena-panel-settings")).toBeVisible();
    const autoSkip = page.getByLabel("Auto-skip playback");
    await expect(autoSkip).toBeVisible();
    const wasChecked = await autoSkip.isChecked();
    await page.getByText("Auto-Skip", { exact: true }).tap();
    await expect(autoSkip).toBeChecked({ checked: !wasChecked });
    // Turn auto-skip back off so playback is observable after locking.
    if (!wasChecked) {
      await page.getByText("Auto-Skip", { exact: true }).tap();
      await expect(autoSkip).not.toBeChecked();
    }
    await page.keyboard.press("Escape");
    await expect(page.getByTestId("arena-panel-settings")).toBeHidden();
    await expect(page.getByTestId("circle-settings")).toBeFocused();

    // Back to Program; the board refits above the lower sheet
    // (never covered by it) and returns to full size on close.
    await page.getByTestId("circle-program").tap();
    const sheet = page.getByTestId("arena-panel-program");
    await expect(sheet).toBeVisible();
    await page.waitForTimeout(900);
    const expandedBox = (await grid.boundingBox())!;
    const sheetBox = (await sheet.boundingBox())!;
    expect(expandedBox.y + expandedBox.height).toBeLessThanOrEqual(sheetBox.y + 2);

    await expect(page.getByRole("button", { name: "EXECUTE", exact: true })).toHaveCount(0);
    await page.getByRole("button", { name: /FORWARD/ }).click();
    const lockButton = page.getByRole("button", { name: "LOCK PROGRAM", exact: true });
    await expect(lockButton).toBeEnabled();
    await lockButton.click();

    // Locking closes the panel; grid keeps the exact same size
    // into playback, and the locked program stays on top.
    await expect(page.getByRole("button", { name: /Skip playback/i })).toBeVisible({ timeout: 15000 });
    await expect(page.getByTestId("arena-panel-program")).toBeHidden();
    const playbackBox = await grid.boundingBox();
    expect(playbackBox).not.toBeNull();
    expect(Math.abs(playbackBox!.width - programmingBox!.width)).toBeLessThan(1);
    expect(Math.abs(playbackBox!.height - programmingBox!.height)).toBeLessThan(1);
  });
});

test.describe("desktop board centering", () => {
  test.use({ viewport: { width: 1400, height: 900 } });

  test("board flush left beside the tabbed rail; tab switches and pan preserve it", async ({ page }) => {
    const state = makeState();
    await mockApi(page, state);
    await page.goto("/arcade?test=true&gridSize=12&coinsToWin=10&botCount=1");
    const grid = page.getByTestId("game-grid");
    await expect(grid).toBeVisible({ timeout: 15000 });
    const toggle = page.getByTestId("circle-program");
    await expect(toggle).toHaveAttribute("aria-selected", "true");
    await page.waitForTimeout(3200); // intro zoom settles

    const openBox = (await grid.boundingBox())!;
    // Square board flush left/top/bottom at viewport height,
    // rail to its right with registers and tabs.
    expect(openBox.x).toBeLessThanOrEqual(1);
    expect(openBox.y).toBeLessThanOrEqual(1);
    expect(Math.abs(openBox.width - 900)).toBeLessThanOrEqual(2);
    expect(Math.abs(openBox.height - 900)).toBeLessThanOrEqual(2);
    const railBox = (await page.getByTestId("desktop-rail").boundingBox())!;
    expect(railBox.x).toBeGreaterThanOrEqual(openBox.x + openBox.width - 1);
    expect(railBox.width).toBeGreaterThanOrEqual(400);
    // Warp pairs use a colored border distinction, no corner label.
    await expect(page.getByTestId("warp-pair-label")).toHaveCount(0);
    const warpBorder = page.getByTestId("warp-pair-border").first();
    if (await warpBorder.count()) {
      await expect(warpBorder).toHaveAttribute("data-warp-border-style", /solid|dashed|dotted|double/);
    }

    // Switching tabs resizes nothing; the board never moves.
    await page.getByTestId("circle-cards").click();
    await expect(page.getByTestId("arena-panel-cards")).toBeVisible();
    await toggle.click();
    await expect(page.getByTestId("arena-panel-program")).toBeVisible();
    await page.waitForTimeout(400);
    const closedBox = (await grid.boundingBox())!;
    expect(Math.abs(closedBox.width - openBox.width)).toBeLessThan(2);
    expect(Math.abs(closedBox.x - openBox.x)).toBeLessThan(2);

    // Pan the board away, then switch tabs: the user's
    // repositioning is preserved, not recentered.
    const before = (await grid.boundingBox())!;
    await page.mouse.move(before.x + before.width / 2, before.y + before.height / 2);
    await page.mouse.down();
    await page.mouse.move(before.x + before.width / 2 + 90, before.y + before.height / 2 + 60, { steps: 12 });
    await page.mouse.up();
    await expect.poll(async () => {
      const box = await grid.boundingBox();
      return box ? Math.abs(box.x - before.x) : 0;
    }, { timeout: 10000 }).toBeGreaterThan(40);
    const pannedBox = (await grid.boundingBox())!;
    await expect(page.getByTestId("desktop-players")).toBeVisible();
    await expect(page.getByTestId("circle-players")).toHaveCount(0);
    await page.getByTestId("circle-cards").click();
    await expect(page.getByTestId("arena-panel-cards")).toBeVisible();
    await toggle.click();
    await page.waitForTimeout(600);
    const afterToggle = (await grid.boundingBox())!;
    expect(Math.abs(afterToggle.x - pannedBox.x)).toBeLessThan(4);
    expect(Math.abs(afterToggle.width - pannedBox.width)).toBeLessThan(4);

    // Show whole board returns to the flush square.
    await page.getByRole("button", { name: "Show whole board" }).click();
    await expect.poll(async () => {
      const box = await grid.boundingBox();
      if (!box) return 999;
      return Math.abs(box.x) + Math.abs(box.y) + Math.abs(box.width - 900);
    }, { timeout: 10000 }).toBeLessThan(6);
  });
});

test.describe("desktop whole board fits at maximum size", () => {
  for (const vp of [{ width: 1024, height: 640 }, { width: 1600, height: 1000 }, { width: 1280, height: 720 }]) {
    for (const gridSize of [4, 12]) {
      test(`whole board fits ${vp.width}x${vp.height} grid ${gridSize}`, async ({ page }) => {
        await page.setViewportSize(vp);
        const state = makeState();
        await mockApi(page, state);
        await page.goto(`/arcade?test=true&gridSize=${gridSize}&coinsToWin=10&botCount=1`);
        const grid = page.getByTestId("game-grid");
        await expect(grid).toBeVisible({ timeout: 15000 });
        await page.getByRole("button", { name: "Show whole board" }).click();
        if (vp.width >= 1100) {
          // Tabbed Rail: flush square sized to viewport height
          // (rail keeps at least 400px), whole board visible.
          const expected = Math.min(vp.height, vp.width - 400);
          await expect.poll(async () => {
            const box = await grid.boundingBox();
            if (!box) return 999;
            return Math.abs(box.x) + Math.abs(box.y) +
              Math.abs(box.width - expected) + Math.abs(box.height - expected);
          }, { timeout: 20000 }).toBeLessThanOrEqual(4);
          const railBox = (await page.getByTestId("desktop-rail").boundingBox())!;
          expect(railBox.width).toBeGreaterThanOrEqual(399);
          const lastTile = (await page.getByTestId(`tile-${gridSize - 1}-${gridSize - 1}`).boundingBox())!;
          expect(lastTile.x + lastTile.width).toBeLessThanOrEqual(railBox.x + 1);
          expect(lastTile.y + lastTile.height).toBeLessThanOrEqual(vp.height + 1);
          return;
        }
        // Below the rail breakpoint: whole board between the
        // floating program strip and the circle bar.
        const bar = page.getByTestId("circle-bar");
        await expect.poll(async () => {
          const tile = await page.getByTestId(`tile-${gridSize - 1}-${gridSize - 1}`).boundingBox();
          const barBox = await bar.boundingBox();
          const box = await grid.boundingBox();
          const stripBox = await page.getByTestId("active-program").boundingBox();
          if (!tile || !barBox || !box || !stripBox) return 999;
          return Math.max(
            tile.y + tile.height - barBox.y,
            stripBox.y + stripBox.height - 1 - box.y
          );
        }, { timeout: 20000 }).toBeLessThanOrEqual(1);
        const box = await grid.boundingBox();
        const barBox = await bar.boundingBox();
        const stripBox = await page.getByTestId("active-program").boundingBox();
        const lastTile = await page.getByTestId(`tile-${gridSize - 1}-${gridSize - 1}`).boundingBox();
        expect(box).not.toBeNull();
        expect(lastTile!.y + lastTile!.height).toBeLessThanOrEqual(barBox!.y + 1);
        expect(box!.x).toBeGreaterThanOrEqual(0);
        expect(box!.y).toBeGreaterThanOrEqual(stripBox!.y + stripBox!.height - 1);
        const availH = barBox!.y - (stripBox!.y + stripBox!.height);
        expect(Math.max(box!.height / availH, box!.width / vp.width)).toBeGreaterThan(0.8);
      });
    }
  }
});

test.describe("username change", () => {
  test("changes callsign with success announcement", async ({ page }) => {
    const state = makeState();
    await mockApi(page, state);
    await page.goto("/profile?settings=1");
    await page.getByLabel("New username").fill("Mica");
    await page.getByRole("button", { name: "Change Username" }).click();
    await expect(page.getByText("Your callsign is now Mica.")).toBeVisible({ timeout: 15000 });
    expect(state.calls).toContain("change-username");
  });

  test("taken name is rejected with associated error", async ({ page }) => {
    const state = makeState({ changeUsernameError: "That username is already taken." });
    await mockApi(page, state);
    await page.goto("/profile?settings=1");
    await page.getByLabel("New username").fill("Enirrisky");
    await page.getByRole("button", { name: "Change Username" }).click();
    await expect(page.getByRole("alert")).toHaveText("That username is already taken.");
  });

  test("cooldown shows next available date and disables the form", async ({ page }) => {
    const state = makeState({
      nextUsernameChangeAt: new Date(Date.now() + 5 * 24 * 3600_000).toISOString(),
    });
    await mockApi(page, state);
    await page.goto("/profile?settings=1");
    await expect(page.getByText(/Next change available/)).toBeVisible({ timeout: 15000 });
    await expect(page.getByLabel("New username")).toBeDisabled();
    await expect(page.getByRole("button", { name: "Change Username" })).toBeDisabled();
  });
});

test.describe("draft autosave + no preview", () => {
  test("queued moves survive reload and no preview is offered", async ({ page }) => {
    const state = makeState({ gameStatus: "active" });
    await mockApi(page, state);
    await page.goto("/game/42");
    await page.getByTestId("circle-program").click();
    await expect(page.getByRole("button", { name: "LOCK PROGRAM" })).toBeVisible({ timeout: 15000 });
    await expect(page.getByText(/preview/i)).toHaveCount(0);
    await page.getByRole("button", { name: "FORWARD", exact: true }).click();
    await expect(page.getByRole("button", { name: /Forward, click to remove/ }).first()).toBeVisible();
    await page.reload();
    await expect(page.getByRole("button", { name: /Forward, click to remove/ }).first()).toBeVisible({ timeout: 15000 });
  });
});

test.describe("friends + rematch", () => {
  test("add a friend from the lobby panel", async ({ page }) => {
    const state = makeState({ recentOpponents: [{ userId: "u-douglas", username: "Douglas" }], searchUsers: [{ userId: "u-enirrisky", username: "Enirrisky" }] } as any);
    await mockApi(page, state);
    await page.goto("/lobby");
    await expect(page.getByRole("heading", { name: "Friends" })).toBeVisible({ timeout: 15000 });
    await expect(page.getByText("Douglas")).toBeVisible();
    await page.getByPlaceholder("Search operators to add...").fill("Enirrisky");
    await page.getByRole("button", { name: "Add Enirrisky as friend" }).click();
    await expect(page.getByRole("button", { name: "Remove Enirrisky from friends" })).toBeVisible({ timeout: 15000 });
    expect(state.calls).toContain("friends-add");
  });

  test("pre-opt-in rematch shows waiting page only, no board or programming", async ({ page }) => {
    const state = makeState({
      gameStatus: "waiting",
      enemyNames: ["HostBot", "GuestBot"],
      rematch: { of: 41, optIns: ["host-user"], playerUserIds: ["host-user", "mock-user", "guest-user"] },
    });
    await mockApi(page, state);
    await page.goto("/game/42");
    await expect(page.getByText(/Play-again lobby/)).toBeVisible({ timeout: 15000 });
    await expect(page.getByText("OPTED IN", { exact: true })).toBeVisible();
    await expect(page.getByText("NOT IN YET", { exact: true })).toHaveCount(2);
    // No board, no programming, no way into the arena before opt-in.
    await expect(page.getByRole("button", { name: "LOCK PROGRAM" })).toHaveCount(0);
    await expect(page.getByRole("button", { name: /Enter Tactical Interface/i })).toHaveCount(0);
    await expect(page.getByText(/Programming phase/)).toHaveCount(0);
    // Opting in while a third operator is still out stays in the lobby.
    await page.getByRole("button", { name: "Opt in to play again" }).click();
    await expect(page.getByText("OPTED IN", { exact: true })).toHaveCount(2, { timeout: 15000 });
    await expect(page.getByText(/Play-again lobby/)).toBeVisible();
    await expect(page.getByRole("button", { name: "LOCK PROGRAM" })).toHaveCount(0);
    expect(state.calls).toContain("rematch-opt-in");
    expect(state.calls).not.toContain("submit-moves");
  });

  test("rematch auto-starts when the last operator opts in", async ({ page }) => {
    const state = makeState({
      gameStatus: "waiting",
      rematch: { of: 41, optIns: ["host-user"], playerUserIds: ["host-user", "mock-user"] },
    });
    await mockApi(page, state);
    await page.goto("/game/42");
    await expect(page.getByText(/Play-again lobby/)).toBeVisible({ timeout: 15000 });
    await page.getByRole("button", { name: "Opt in to play again" }).click();
    // Board opens without the host pressing start.
    await expect(page.getByTestId("circle-program")).toBeVisible({ timeout: 15000 });
    await expect(page.getByText(/Play-again lobby/)).toHaveCount(0);
    expect(state.calls).toContain("rematch-opt-in");
    expect(state.calls).not.toContain("start-game");
  });

  test("completed game shows standings and play again only, no programming UI", async ({ page }) => {
    const state = makeState({ gameStatus: "completed", playerCoins: 10, enemyCoins: 8, turnCount: 11 });
    await mockApi(page, state);
    await page.goto("/game/AbC123xYz9Qq");
    await expect(page.getByRole("heading", { name: "GAME COMPLETED" })).toBeVisible({ timeout: 15000 });
    await expect(page.getByText("MockRobot wins")).toBeVisible();
    await expect(page.getByLabel("Final standings")).toContainText("10 coins");
    await expect(page.getByLabel("Final standings")).toContainText("8 coins");
    await expect(page.getByRole("button", { name: "LOCK PROGRAM" })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "FORWARD", exact: true })).toHaveCount(0);
    await expect(page.getByText(/Programming phase/)).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Play again", exact: true })).toBeVisible();
  });

  test("rematch click from completed share link opens waiting lobby opted in", async ({ page }) => {
    const state = makeState({ gameStatus: "completed", playerCoins: 10, enemyCoins: 8, turnCount: 11 });
    await mockApi(page, state);
    await page.goto("/game/AbC123xYz9Qq");
    await page.getByRole("button", { name: "Play again", exact: true }).click();
    await expect(page).toHaveURL(/\/game\/RematchPubId1/, { timeout: 15000 });
    await expect(page.getByText(/Play-again lobby/)).toBeVisible({ timeout: 15000 });
    await expect(page.getByText("OPTED IN", { exact: true })).toBeVisible();
    await expect(page.getByText("NOT IN YET", { exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: "LOCK PROGRAM" })).toHaveCount(0);
    expect(state.calls).toContain("create-rematch");
  });

  test("rematch invite notification opts in and lands in waiting lobby", async ({ page }) => {
    const state = makeState({
      gameStatus: "waiting",
      rematch: { of: 41, optIns: ["host-user"], playerUserIds: ["host-user", "mock-user", "guest-user"] },
      notifications: [{
        id: 7, type: "rematch_invite", title: "Play again?",
        message: "HostBot wants to play again. Opt in to play.",
        payload: JSON.stringify({ gameId: 42, rematchOf: 41 }),
        createdAt: new Date().toISOString(),
      }],
    });
    await mockApi(page, state);
    await page.goto("/lobby");
    await page.getByRole("button", { name: /Notifications/ }).click();
    await page.getByRole("button", { name: "Opt in to play again" }).click();
    await expect(page).toHaveURL(/\/game\/42/, { timeout: 15000 });
    await expect(page.getByText(/Play-again lobby/)).toBeVisible({ timeout: 15000 });
    expect(state.calls).toContain("rematch-opt-in");
  });

  test("host can start a waiting game from the game room", async ({ page }) => {
    const state = makeState({ gameStatus: "waiting", playerIsHost: true });
    await mockApi(page, state);
    await page.goto("/game/42");
    await expect(page.getByText("GAME ROOM")).toBeVisible({ timeout: 15000 });
    await expect(page.getByRole("button", { name: "LOCK PROGRAM" })).toHaveCount(0);
    await page.getByRole("button", { name: "INITIALIZE BATTLE" }).click();
    await expect(page.getByTestId("circle-program")).toBeVisible({ timeout: 15000 });
    expect(state.calls).toContain("start-game");
  });

  test("failed lock keeps the queued program and explains why", async ({ page }) => {
    const state = makeState({
      gameStatus: "active",
      submitMovesError: "Opt in to the play-again game before locking a program.",
    });
    await mockApi(page, state);
    await page.goto("/game/42");
    await page.getByTestId("circle-program").click();
    await expect(page.getByRole("button", { name: "LOCK PROGRAM" })).toBeVisible({ timeout: 15000 });
    await page.getByRole("button", { name: "FORWARD", exact: true }).click();
    await expect(page.getByRole("button", { name: /Forward, click to remove/ }).first()).toBeVisible();
    await page.getByRole("button", { name: "LOCK PROGRAM" }).click();
    await expect(page.getByRole("alert")).toContainText("Opt in to the play-again game", { timeout: 15000 });
    // Queue preserved, still programming.
    await expect(page.getByRole("button", { name: /Forward, click to remove/ }).first()).toBeVisible();
    await expect(page.getByRole("button", { name: "LOCK PROGRAM" })).toBeEnabled();
    // Clearing the failure lets the same queue lock.
    state.submitMovesError = null;
    await page.getByRole("button", { name: "LOCK PROGRAM" }).click();
    await expect(page.getByText("Program locked in.")).toBeVisible({ timeout: 15000 });
  });
});

test.describe("share link + playback", () => {
  test("non-player opening a completed game link sees standings and playback", async ({ page }) => {
    const state = makeState({
      spectator: {
        spectator: true, gameId: 42, publicId: "AbC123xYz9Qq",
        gameName: "Regression Game", gameStatus: "completed", currentTurn: 3,
        maxPlayers: 4, gridSize: 4, coinsToWin: 10,
        walls: [{ x: 1, y: 1 }],
        hazards: [
          { type: "CONVEYOR", pos: { x: 0, y: 1 }, dir: 1 },
          { type: "COIN_SPAWNER", pos: { x: 2, y: 2 }, interval: 5, nextSpawnTurn: 4 },
        ],
        players: [
          { username: "Enirrisky", coins: 10, team: "PLAYER_1" },
          { username: "Mica", coins: 7, team: "PLAYER_2" },
        ],
        history: [{
          turnNumber: 1,
          executionLog: [
            { reason: "INITIAL", robots: [{ id: "1", name: "Enirrisky", position: { x: 0, y: 0 }, facing: 1, coins: 0, color: "cyan" }, { id: "2", name: "Mica", position: { x: 3, y: 3 }, facing: 3, coins: 0, color: "fuchsia" }], coins: [{ x: 2, y: 2 }], bullets: [], mines: [] },
            { reason: "MOVE_FORWARD", robots: [{ id: "1", name: "Enirrisky", position: { x: 1, y: 0 }, facing: 1, coins: 1, color: "cyan" }, { id: "2", name: "Mica", position: { x: 3, y: 2 }, facing: 3, coins: 0, color: "fuchsia" }], coins: [], bullets: [{ id: "b1", ownerId: "1", pos: { x: 2, y: 0 }, direction: 1 }], mines: [{ id: "m1", ownerId: "2", pos: { x: 3, y: 0 } }] },
          ],
          movesData: [],
        }],
      },
    });
    await mockApi(page, state);
    await page.goto("/game/AbC123xYz9Qq");
    await expect(page.getByText("Game completed")).toBeVisible({ timeout: 15000 });
    await expect(page.getByRole("list", { name: "Standings" }).getByRole("listitem").filter({ hasText: "Enirrisky" }).first()).toContainText("10");
    await expect(page.getByRole("heading", { name: "Playback" })).toBeVisible();
    await expect(page.getByText(/Turn 1, step 1 of 2/)).toBeVisible();
    // Playback uses the real board renderer, not a letter grid.
    await expect(page.getByTestId("game-grid")).toBeVisible();
    await expect(page.getByTestId("tile-1-1")).toHaveAttribute("aria-label", /wall/i);
    await expect(page.getByTestId("tile-0-1")).toHaveAttribute("aria-label", /conveyor/i);
    await expect(page.getByTestId("tile-2-2")).toHaveAttribute("aria-label", /coin spawner/i);
    await expect(page.getByTestId("robot-1")).toBeVisible();
    await expect(page.getByTestId("robot-2")).toBeVisible();
    await page.getByRole("button", { name: "Next step" }).click();
    await expect(page.getByText(/step 2 of 2.*Enirrisky at column 2, row 1/)).toBeVisible();
    await expect(page.getByTestId("bullet-tile")).toBeVisible();
    // Hidden mines never render for spectators in playback.
    await expect(page.getByTestId("mine")).toHaveCount(0);
    await expect(page.getByTestId("tile-3-0")).not.toHaveAttribute("aria-label", /mine/i);
  });
});

test.describe("blind playability", () => {
  test("full turn by keyboard only, with board summary and queued readout", async ({ page }) => {
    const state = makeState({ gameStatus: "active" });
    await mockApi(page, state);
    await page.goto("/game/42");
    await expect(page.getByTestId("circle-program")).toBeVisible({ timeout: 15000 });

    // Perceive the board as text (screen-reader board summary; the
    // visible sidebar block is the Game Info accordion).
    await expect(page.getByText(/12 by 12 arena\. Turn 1/)).toBeAttached();
    await expect(page.getByText(/Your robit: column 2, row 2, facing North, 0 coins/)).toBeAttached();
    await expect(page.getByText(/HostBot: column 4, row 4/)).toBeAttached();

    // Program by keyboard: open Program, focus FORWARD, Enter twice, turn right.
    await page.getByTestId("circle-program").focus();
    await page.keyboard.press("Enter");
    await page.getByRole("button", { name: "FORWARD", exact: true }).focus();
    await page.keyboard.press("Enter");
    await page.keyboard.press("Enter");
    await page.getByRole("button", { name: "RIGHT", exact: true }).focus();
    await page.keyboard.press("Enter");

    // Queued program read back slot by slot without outcome prediction.
    const readout = page.getByTestId("active-program-readout");
    await expect(readout).toContainText("1: Forward");
    await expect(readout).toContainText("3: Turn right");
    await expect(readout).not.toContainText("ending at");

    // Lock in by keyboard and hear confirmation state.
    await page.getByRole("button", { name: "LOCK PROGRAM" }).focus();
    await page.keyboard.press("Enter");
    // Locking keeps the desktop rail tab selected and the
    // pinned lock button shows the locked state.
    await expect(page.getByTestId("rail-lock-program")).toContainText("LOCKED", { timeout: 15000 });
    await expect(page.getByTestId("arena-panel-program")).toBeVisible();
    await expect(page.getByTestId("circle-program")).toHaveAttribute("aria-selected", "true");
    expect(state.calls).toContain("submit-moves");
  });
});

test.describe("forgot password", () => {
  test("request form gives generic confirmation; reset without token is handled", async ({ page }) => {
    const state = makeState();
    await mockApi(page, state);
    await page.route("**/request-password-reset*", (route) =>
      route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ status: true }) }));
    await page.goto("/forgot-password");
    await page.getByLabel("Email Address").fill("nobody@example.com");
    await page.getByRole("button", { name: "Send reset link" }).click();
    await expect(page.getByRole("status")).toContainText("If an account exists for that email");

    await page.goto("/reset-password");
    await expect(page.getByRole("alert")).toContainText("invalid or has expired");
    await expect(page.getByRole("button", { name: "Request a new link" })).toBeVisible();
  });

  test("reset form validates confirmation match", async ({ page }) => {
    const state = makeState();
    await mockApi(page, state);
    await page.goto("/reset-password?token=test-token");
    await page.getByLabel("New password", { exact: true }).fill("longenough1");
    await page.getByLabel("Confirm new password", { exact: true }).fill("different1");
    await page.getByRole("button", { name: "Reset password" }).click();
    await expect(page.getByRole("alert")).toContainText("Passwords do not match");
  });
});

test.describe("profile links and copy link", () => {
  test("friends and recent opponents link to profiles; add friend stays separate", async ({ page }) => {
    const state = makeState({
      friends: [{ userId: "u1", username: "Enirrisky" }],
      recentOpponents: [{ userId: "u2", username: "Douglas Botworks" }],
    } as any);
    await mockApi(page, state);
    await page.goto("/lobby");
    const friend = page.getByRole("link", { name: "View Enirrisky's profile" });
    await expect(friend).toBeVisible({ timeout: 15000 });
    await expect(friend).toHaveAttribute("href", "/profile/Enirrisky");
    const recent = page.getByRole("link", { name: "View Douglas Botworks's profile" });
    await expect(recent).toHaveAttribute("href", "/profile/Douglas%20Botworks");
    await expect(page.getByRole("button", { name: "Add Douglas Botworks as friend" })).toBeVisible();
  });

  test("active game page hides Copy Link because it cannot be joined", async ({ page }) => {
    const state = makeState({ gameStatus: "active" });
    await mockApi(page, state);
    await page.goto("/game/42");
    await expect(page.getByRole("button", { name: "Copy Link" })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Copy invite link" })).toHaveCount(0);
  });
});

test.describe("email settings", () => {
  test("shows address, change form, and persists update opt-in", async ({ page }) => {
    const state = makeState();
    await mockApi(page, state);
    await page.goto("/profile?settings=1");
    await expect(page.getByRole("heading", { name: "Email Settings" })).toBeVisible({ timeout: 15000 });
    await expect(page.getByLabel("New email")).toBeVisible();
    await expect(page.getByLabel("Current password", { exact: true })).toBeVisible();
    const toggle = page.getByRole("switch", { name: "Email me game updates" });
    await expect(toggle).not.toBeChecked();
    await toggle.check();
    await expect(page.getByText(/Game update emails on/)).toBeVisible();
    await expect.poll(() => state.calls).toContain("email-settings-save");
    expect(state.emailUpdatesEnabled).toBe(true);
    await page.reload();
    await expect(page.getByRole("switch", { name: "Email me game updates" })).toBeChecked({ timeout: 15000 });
  });
});

test.describe("tutorial", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, reducedMotion: "reduce" });

  test("short beats: location, players, hazard, program, remove, cards, win", async ({ page }) => {
    await mockApi(page, makeState());
    await page.goto("/arcade?tutorial=0&forceNew=true");
    await expect(page.getByText("This is you. First to 3 coins wins.", { exact: true })).toBeVisible({ timeout: 15000 });
    await expect(page.getByTestId("game-starting-banner")).toHaveCSS("pointer-events", "none");
    await expect(page.locator('meta[name="viewport"]')).toHaveAttribute("content", /user-scalable=no/);
    await expect(page.locator("body")).toHaveCSS("overflow", "hidden");
    for (const panel of ["settings", "players", "program", "cards"]) {
      await expect(page.getByTestId(`arena-panel-${panel}`)).toBeHidden();
    }
    const grid = await page.getByTestId("game-grid").boundingBox();
    expect(grid).not.toBeNull();
    expect(grid!.x).toBeGreaterThanOrEqual(0);
    expect(grid!.x + grid!.width).toBeLessThanOrEqual(390);
    expect(grid!.y).toBeGreaterThanOrEqual(0);
    expect(grid!.y + grid!.height).toBeLessThanOrEqual(844);

    await page.getByRole("button", { name: "Next", exact: true }).tap();
    await expect(page.getByText("Tap Players.", { exact: true })).toBeVisible();
    await page.getByTestId("circle-players").tap();
    await expect(page.getByText("Tap a player to find them on the board.", { exact: true })).toBeVisible();
    // Closing and reopening a panel never traps the tutorial.
    await page.getByTestId("circle-players").tap();
    await page.getByTestId("circle-players").tap();
    await page.locator('[data-tutorial-target="player-bot-0"]').tap();
    await expect(page.getByText("Tap a hazard to see what it does.", { exact: true })).toBeVisible();
    await page.getByTestId("tile-1-0").tap();
    await expect(page.getByText("Tap it again to close that.", { exact: true })).toBeVisible();
    await expect(page.getByText(/CONVEYOR/)).toBeVisible();
    await page.getByTestId("tile-1-0").tap();

    await expect(page.getByText("Tap Program.", { exact: true })).toBeVisible();
    await page.getByTestId("circle-program").tap();
    await expect(page.getByText("Tap RIGHT to program a move.", { exact: true })).toBeVisible();
    await page.locator('[data-tutorial-target="cmd-right"]').tap();
    await expect(page.getByText("Tap that move up top to remove it.", { exact: true })).toBeVisible();
    await page.getByRole("button", { name: /Turn right, click to remove/ }).tap();

    await expect(page.getByText("Tap Cards.", { exact: true })).toBeVisible();
    await page.getByTestId("circle-cards").tap();
    await expect(page.getByText("Tap Double Forward to use it.", { exact: true })).toBeVisible();
    await page.locator('[data-tutorial-target="card-card_double_forward"]').tap();
    await expect(page.getByText("Trade in U-Turn for a new card.", { exact: true })).toBeVisible();
    await page.locator('[data-tutorial-target="card-trade-card_u_turn"]').tap();

    await expect(page.getByText("Tap Program.", { exact: true })).toBeVisible();
    await page.getByTestId("circle-program").tap();
    const move = page.getByRole("button", { name: "FORWARD", exact: true });
    await expect(page.getByText("Tap FORWARD for the next coin.", { exact: true })).toBeVisible();
    await move.tap();
    await expect(page.getByText("Tap FORWARD again.", { exact: true })).toBeVisible();
    await move.tap();
    await expect(page.getByText("Tap RIGHT to turn south.", { exact: true })).toBeVisible();
    await page.getByRole("button", { name: "RIGHT", exact: true }).tap();
    await expect(page.getByText("Tap FORWARD once more.", { exact: true })).toBeVisible();
    await move.tap();
    await expect(page.getByText("Tap LOCK PROGRAM. Empty slots just stay.", { exact: true })).toBeVisible();
    expect(page.url()).toContain("tutorial=16");
    await page.getByRole("button", { name: "LOCK PROGRAM", exact: true }).first().tap();
    await expect(page.getByTestId("arena-panel-program")).toBeHidden();
    await expect(page.getByText("Last turn sits above this turn.", { exact: true })).toBeVisible({ timeout: 30000 });
    await page.getByRole("button", { name: "Next", exact: true }).tap();
    await expect(page.getByText(/Tap FORWARD twice to take the win/)).toBeVisible();
    await move.tap();
    await expect(page.getByText(/1 of 2/)).toBeVisible();
    await move.tap();
    await expect(page.getByText("Tap LOCK PROGRAM.", { exact: true })).toBeVisible();
    await page.getByRole("button", { name: "LOCK PROGRAM", exact: true }).first().tap();
    await expect(page.getByText(/WINS!/)).toBeVisible({ timeout: 30000 });
  });

  test("setup caps coins at 18, toggles specific cards, hides spawners", async ({ page }) => {
    await mockApi(page, makeState());
    await page.goto("/");
    const coins = page.getByRole("slider", { name: "Coins required to win" });
    await expect(coins).toBeVisible({ timeout: 15000 });
    await expect(coins).toHaveAttribute("max", "18");
    await expect(page.getByRole("checkbox", { name: /Spawners/ })).toHaveCount(0);
    const uturn = page.getByRole("checkbox", { name: "U-Turn card" });
    await expect(uturn).toBeChecked();
    await uturn.click();
    await expect(uturn).not.toBeChecked();
  });
});

test.describe("tutorial route", () => {
  test("/tutorial redirects to the guided arcade tutorial, not a blank page", async ({ page }) => {
    const state = makeState();
    await mockApi(page, state);
    await page.goto("/tutorial");
    await expect(page).toHaveURL(/\/arcade\?tutorial=0/);
    await expect(page.getByTestId("active-program")).toBeVisible({ timeout: 15000 });
  });
});
