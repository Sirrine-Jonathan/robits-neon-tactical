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

    await page.getByRole("button", { name: /EXIT TO MENU/i }).click();
    await expect(page.getByRole("button", { name: "Save & Exit" })).toHaveCount(0);
    await expect(page).not.toHaveURL(/\/arcade/, { timeout: 15000 });
    await expect(page.getByText(/Continue Your Arcade Game/i)).toBeVisible({ timeout: 15000 });
  });

  test("multiplayer never offers Save & Exit and exits to the lobby", async ({ page }) => {
    const state = makeState({ gameStatus: "active" });
    await mockApi(page, state);
    await page.goto("/game/42");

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
    await expect(page.getByText("Mission Invite")).toBeVisible({ timeout: 15000 });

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

  test("submit button says LOCK PROGRAM and grid size is constant into playback", async ({ page }) => {
    const state = makeState();
    await mockApi(page, state);
    await page.goto("/arcade?test=true&gridSize=4&coinsToWin=2&botCount=1");

    const grid = page.getByTestId("game-grid");
    await expect(grid).toBeVisible({ timeout: 15000 });
    const programmingBox = await grid.boundingBox();
    expect(programmingBox).not.toBeNull();
    // Whole board fits the available space above the panel: on
    // this viewport height is the constraint, so the square grid
    // is a little narrower than the 390px width.
    expect(programmingBox!.width).toBeGreaterThan(340);
    // With programming open, the whole board sits centered
    // horizontally towards the top of the available space above
    // the panel sheet, fully in view.
    await expect.poll(async () => {
      const box = await grid.boundingBox();
      const sheet = await page.locator("#program-commands-sheet").boundingBox();
      const header = await page.getByTestId("arena-header").boundingBox();
      if (!box || !sheet || !header) return 999;
      const topGap = box.y - (header.y + header.height);
      const bottomGap = sheet.y - (box.y + box.height);
      return Math.max(topGap < 40 ? 999 : 0, bottomGap < 0 ? 999 : 0);
    }, { timeout: 10000 }).toBeLessThan(28);
    // Zoom toolbar stays centered over the board on mobile (the
    // desktop draggable toolbar must not pull it off center).
    const toolbarBox = await page.getByTestId("board-toolbar").boundingBox();
    expect(toolbarBox).not.toBeNull();
    expect(Math.abs(toolbarBox!.x + toolbarBox!.width / 2 - 195)).toBeLessThan(2);
    expect(toolbarBox!.x).toBeGreaterThanOrEqual(0);
    // No exit in the zoom toolbar; the Players row carries an
    // icon-only Exit instead.
    await expect(page.getByTestId("board-toolbar").getByRole("button", { name: "Quit" })).toHaveCount(0);
    await expect(page.getByTestId("board-toolbar").getByRole("button", { name: "Exit" })).toHaveCount(0);
    const headerExit = page.getByTestId("arena-header").getByRole("button", { name: "Exit" });
    await expect(headerExit).toBeVisible();
    await expect(headerExit).toHaveText("");
    // Mobile programming sheet keeps its own header with an X to
    // close, as before the desktop rework.
    await expect(page.getByRole("button", { name: "Close programming panel" })).toBeVisible();
    // Player names/coins start closed on mobile so the board gets
    // the space; the larger Players row expands them upward again
    // and houses the hamburger menu and header controls.
    const playersToggle = page.getByRole("button", { name: "Players: expand player list" });
    await expect(playersToggle).toHaveAttribute("aria-expanded", "false");
    await expect(page.getByTestId("score-display")).toBeHidden();
    const toggleBox = await playersToggle.boundingBox();
    expect(toggleBox).not.toBeNull();
    expect(toggleBox!.height).toBeGreaterThanOrEqual(44);
    await playersToggle.tap();
    await expect(page.getByTestId("score-display")).toBeVisible();
    // Bottom row: leader on the left, X icon only at far right.
    await expect(page.getByText("Tie for 1st")).toBeVisible();
    // Close button sits at the panel's bottom right when opened.
    const panelBox = await page.locator("#mobile-players-panel").boundingBox();
    const closePlayers = page.getByRole("button", { name: "Close players" });
    const closeBox = await closePlayers.boundingBox();
    expect(panelBox).not.toBeNull();
    expect(closeBox).not.toBeNull();
    expect(closeBox!.x + closeBox!.width).toBeGreaterThan(panelBox!.x + panelBox!.width - 16);
    expect(closeBox!.y + closeBox!.height).toBeGreaterThan(panelBox!.y + panelBox!.height - 16);
    await expect(closePlayers).toHaveText("");
    await closePlayers.tap();
    await expect(page.getByTestId("score-display")).toBeHidden();
    await expect(playersToggle).toBeFocused();
    // Single mobile header row, now the Players row itself.
    const headerBox = await page.getByTestId("arena-header").boundingBox();
    expect(headerBox).not.toBeNull();
    expect(headerBox!.height).toBeLessThan(56);
    // The hamburger lives in that same row.
    const menuInHeader = await page.evaluate((gridSize) => {
      const header = document.querySelector('[data-testid="arena-header"]');
      const menu = document.querySelector('button[aria-label="Playback controls"]');
      return !!header && !!menu && header.contains(menu);
    });
    expect(menuInHeader).toBe(true);
    // Secondary playback controls hide behind the header menu button.
    await expect(page.getByRole("button", { name: "Skip playback" })).toBeHidden();
    const menuButton = page.getByRole("button", { name: "Playback controls" });
    await menuButton.tap();
    await expect(menuButton).toHaveAttribute("aria-expanded", "true");
    await expect(page.getByLabel("Auto-skip playback")).toBeVisible();
    // Menu must paint above the board, not behind it (regression:
    // board container painted over the dropdown, hamburger looked dead).
    const menuIsTopmost = await page.evaluate((gridSize) => {
      const menu = document.getElementById("arena-secondary-controls");
      if (!menu) return false;
      const rect = menu.getBoundingClientRect();
      const el = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
      return !!el && menu.contains(el);
    });
    expect(menuIsTopmost).toBe(true);
    const autoSkip = page.getByLabel("Auto-skip playback");
    const wasChecked = await autoSkip.isChecked();
    await page.getByText("Auto-Skip", { exact: true }).tap();
    await expect(autoSkip).toBeChecked({ checked: !wasChecked });
    await page.keyboard.press("Escape");
    await expect(menuButton).toHaveAttribute("aria-expanded", "false");
    await expect(page.getByLabel("Auto-skip playback")).toBeHidden();
    await expect(menuButton).toBeFocused();
    await menuButton.tap();
    await expect(menuButton).toHaveAttribute("aria-expanded", "true");
    await page.touchscreen.tap(20, 400);
    await expect(menuButton).toHaveAttribute("aria-expanded", "false");
    // Turn auto-skip back off so playback is observable after locking.
    if (await autoSkip.isChecked()) {
      await menuButton.tap();
      await page.getByText("Auto-Skip", { exact: true }).tap();
      await expect(autoSkip).not.toBeChecked();
      await page.keyboard.press("Escape");
    }

    // Programming panel is open by default on mobile; it overlays
    // the board without resizing the grid.
    await expect(
      page.getByRole("button", { name: "Program: collapse programming panel" })
    ).toHaveAttribute("aria-expanded", "true");
    const expandedBox = await grid.boundingBox();
    expect(Math.abs(expandedBox!.width - programmingBox!.width)).toBeLessThan(1);
    expect(Math.abs(expandedBox!.height - programmingBox!.height)).toBeLessThan(1);

    // No EXECUTE button anywhere; locking in is the wording.
    await expect(page.getByRole("button", { name: "EXECUTE", exact: true })).toHaveCount(0);
    await page.getByRole("button", { name: /FORWARD/ }).click();
    const lockButton = page.getByRole("button", { name: "LOCK PROGRAM", exact: true });
    await expect(lockButton).toBeEnabled();
    await lockButton.click();

    // During playback the panel used to collapse on mobile and the
    // grid grew; it must now keep the exact same size.
    await expect(page.getByText("Replay Active")).toBeVisible({ timeout: 15000 });
    const playbackBox = await grid.boundingBox();
    expect(playbackBox).not.toBeNull();
    expect(Math.abs(playbackBox!.width - programmingBox!.width)).toBeLessThan(1);
    expect(Math.abs(playbackBox!.height - programmingBox!.height)).toBeLessThan(1);
  });
});

test.describe("desktop board centering", () => {
  test.use({ viewport: { width: 1400, height: 900 } });

  test("Show whole board and program panel open/close center towards the top; pan is preserved", async ({ page }) => {
    const state = makeState();
    await mockApi(page, state);
    await page.goto("/arcade?test=true&gridSize=12&coinsToWin=10&botCount=1");
    const grid = page.getByTestId("game-grid");
    await expect(grid).toBeVisible({ timeout: 15000 });
    const sheet = page.locator("#program-commands-sheet");
    const toggle = page.getByRole("button", { name: /Program: (collapse|expand) programming panel/ });

    const geometry = async () => {
      const box = await grid.boundingBox();
      const sheetBox = await sheet.boundingBox();
      const toolbar = await page.getByTestId("board-toolbar").boundingBox();
      if (!box || !toolbar) return null;
      return { box, sheetBox, toolbar };
    };
    // Panel open by default: whole board fits above the panel,
    // centered horizontally, towards the top of the board area.
    await expect(toggle).toHaveAttribute("aria-expanded", "true");
    await page.waitForTimeout(800);
    await expect.poll(async () => {
      const g = await geometry();
      if (!g || !g.sheetBox) return 999;
      return g.box.y + g.box.height - g.sheetBox.y;
    }, { timeout: 10000 }).toBeLessThan(4);

    const openBox = (await geometry())!.box;
    // Desktop: no title-only strip above the board; the game
    // title sits at the top of the sidebar.
    const sidebarTitle = page.getByTestId("arena-game-title");
    await expect(sidebarTitle).toBeVisible();
    const sidebarBox0 = await page.getByTestId("arena-sidebar").boundingBox();
    const titleBox = await sidebarTitle.boundingBox();
    expect(titleBox!.y - sidebarBox0!.y).toBeLessThan(24);
    // Whole board: bottom row fully above the program sheet,
    // using the maximum space (not capped below the fit).
    const lastTile = await page.getByTestId("tile-11-11").boundingBox();
    const sheetBox0 = await sheet.boundingBox();
    expect(lastTile!.y + lastTile!.height).toBeLessThanOrEqual(sheetBox0!.y + 1);
    expect(openBox.height).toBeGreaterThan(500);
    // Warp pair indicator sits in its tile's bottom-right
    // corner, not over the zigzag center.
    const warpLabel = page.getByTestId("warp-pair-label").first();
    if (await warpLabel.count()) {
      const labelBox = await warpLabel.boundingBox();
      const tileBox = await warpLabel.evaluate((el) => {
        const tile = el.closest('[data-testid^="tile-"]')!.getBoundingClientRect();
        return { x: tile.x, y: tile.y, width: tile.width, height: tile.height };
      });
      expect(labelBox!.x).toBeGreaterThan(tileBox.x + tileBox.width / 2);
      expect(labelBox!.y).toBeGreaterThan(tileBox.y + tileBox.height / 2);
      expect(labelBox!.x + labelBox!.width).toBeLessThanOrEqual(tileBox.x + tileBox.width + 1);
      expect(labelBox!.y + labelBox!.height).toBeLessThanOrEqual(tileBox.y + tileBox.height + 1);
    }
    const sidebar = await page.getByTestId("arena-sidebar").boundingBox();
    expect(sidebar).not.toBeNull();
    // Board center is left of the sidebar, roughly centered in
    // the remaining width.
    expect(openBox.x + openBox.width / 2).toBeLessThan(sidebar!.x);
    expect(openBox.x).toBeGreaterThan(0);

    // Close the panel: board recenters in the taller space.
    await toggle.click();
    await expect(toggle).toHaveAttribute("aria-expanded", "false");
    // Maximum fit: closing the panel grows the board to fill
    // the taller space (its top stays below the toolbar).
    await expect.poll(async () => {
      const g = await geometry();
      return g ? g.box.height - openBox.height : 0;
    }, { timeout: 10000 }).toBeGreaterThan(10);
    const closedBox = (await geometry())!.box;
    expect(closedBox.height).toBeGreaterThan(openBox.height);

    // Reopen: back to the same top-of-available position as
    // pressing Show whole board with the panel open.
    await toggle.click();
    await expect(toggle).toHaveAttribute("aria-expanded", "true");
    await expect.poll(async () => {
      const g = await geometry();
      return g ? Math.abs(g.box.y - openBox.y) + Math.abs(g.box.height - openBox.height) : 999;
    }, { timeout: 10000 }).toBeLessThan(4);

    // Pan the board away, then toggle the panel: the user's
    // repositioning is preserved, not recentered.
    const before = (await geometry())!.box;
    await page.mouse.move(before.x + before.width / 2, before.y + before.height / 2);
    await page.mouse.down();
    await page.mouse.move(before.x + before.width / 2 + 90, before.y + before.height / 2 + 60, { steps: 12 });
    await page.mouse.up();
    await expect.poll(async () => {
      const g = await geometry();
      return g ? Math.abs(g.box.x - before.x) : 0;
    }, { timeout: 10000 }).toBeGreaterThan(40);
    const pannedBox = (await geometry())!.box;
    await toggle.click();
    await expect(toggle).toHaveAttribute("aria-expanded", "false");
    await page.waitForTimeout(600);
    const afterToggle = (await geometry())!.box;
    expect(Math.abs(afterToggle.x - pannedBox.x)).toBeLessThan(4);
    expect(Math.abs(afterToggle.width - pannedBox.width)).toBeLessThan(4);

    // Show whole board with the panel closed, then open it: same
    // top-of-available position as before.
    await page.getByRole("button", { name: "Show whole board" }).click();
    await page.waitForTimeout(600);
   
    await toggle.click();
    await expect(toggle).toHaveAttribute("aria-expanded", "true");
    await page.waitForTimeout(800);
   
    await expect.poll(async () => {
      const g = await geometry();
      return g ? Math.abs(g.box.y - openBox.y) + Math.abs(g.box.height - openBox.height) : 999;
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
        await expect.poll(async () => {
          const tile = await page.getByTestId(`tile-${gridSize - 1}-${gridSize - 1}`).boundingBox();
          const sheet = await page.locator("#program-commands-sheet").boundingBox();
          return tile && sheet ? tile.y + tile.height - sheet.y : 999;
        }, { timeout: 10000 }).toBeLessThanOrEqual(1);
        const box = await grid.boundingBox();
        const sheetBox = await page.locator("#program-commands-sheet").boundingBox();
        const lastTile = await page.getByTestId(`tile-${gridSize - 1}-${gridSize - 1}`).boundingBox();
        expect(box).not.toBeNull();
        expect(lastTile!.y + lastTile!.height).toBeLessThanOrEqual(sheetBox!.y + 1);
        expect(box!.x).toBeGreaterThanOrEqual(0);
        expect(box!.y).toBeGreaterThanOrEqual(0);
        // Maximum space: board nearly fills the height above
        // the sheet (toolbar + margins aside) or the width.
        const availH = sheetBox!.y;
        expect(Math.max(box!.height / availH, box!.width / vp.width)).toBeGreaterThan(0.65);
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
    await expect(page.getByRole("button", { name: "LOCK PROGRAM" })).toBeVisible({ timeout: 15000 });
    await expect(page.getByText(/preview/i)).toHaveCount(0);
    await page.getByRole("button", { name: "FORWARD", exact: true }).click();
    await expect(page.getByRole("button", { name: /Forward, click to remove/ })).toBeVisible();
    await page.reload();
    await expect(page.getByRole("button", { name: /Forward, click to remove/ })).toBeVisible({ timeout: 15000 });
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
    await expect(page.getByRole("button", { name: "LOCK PROGRAM" })).toBeVisible({ timeout: 15000 });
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
    await expect(page.getByRole("button", { name: "LOCK PROGRAM" })).toBeVisible({ timeout: 15000 });
    expect(state.calls).toContain("start-game");
  });

  test("failed lock keeps the queued program and explains why", async ({ page }) => {
    const state = makeState({
      gameStatus: "active",
      submitMovesError: "Opt in to the play-again game before locking a program.",
    });
    await mockApi(page, state);
    await page.goto("/game/42");
    await expect(page.getByRole("button", { name: "LOCK PROGRAM" })).toBeVisible({ timeout: 15000 });
    await page.getByRole("button", { name: "FORWARD", exact: true }).click();
    await expect(page.getByRole("button", { name: /Forward, click to remove/ })).toBeVisible();
    await page.getByRole("button", { name: "LOCK PROGRAM" }).click();
    await expect(page.getByRole("alert")).toContainText("Opt in to the play-again game", { timeout: 15000 });
    // Queue preserved, still programming.
    await expect(page.getByRole("button", { name: /Forward, click to remove/ })).toBeVisible();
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
    await expect(page.getByRole("button", { name: "LOCK PROGRAM" })).toBeVisible({ timeout: 15000 });

    // Perceive the board as text (screen-reader board summary; the
    // visible sidebar block is the Game Info accordion).
    await expect(page.getByText(/12 by 12 arena\. Turn 1/)).toBeAttached();
    await expect(page.getByText(/Your robit: column 2, row 2, facing North, 0 coins/)).toBeAttached();
    await expect(page.getByText(/HostBot: column 4, row 4/)).toBeAttached();

    // Program by keyboard: focus FORWARD, activate with Enter twice, turn right.
    await page.getByRole("button", { name: "FORWARD", exact: true }).focus();
    await page.keyboard.press("Enter");
    await page.keyboard.press("Enter");
    await page.getByRole("button", { name: "RIGHT", exact: true }).focus();
    await page.keyboard.press("Enter");

    // Queued program read back slot by slot without outcome prediction.
    const readout = page.getByTestId("queued-readout");
    await expect(readout).toContainText("1: Forward");
    await expect(readout).toContainText("3: Turn right");
    await expect(readout).not.toContainText("ending at");

    // Lock in by keyboard and hear confirmation state.
    await page.getByRole("button", { name: "LOCK PROGRAM" }).focus();
    await page.keyboard.press("Enter");
    // Locking collapses the programming panel.
    await expect(page.getByRole("button", { name: "Program: expand programming panel" })).toBeVisible({ timeout: 15000 });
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

  test("active game page shows Copy Link and player profile links", async ({ page, context }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    const state = makeState({ gameStatus: "active" });
    await mockApi(page, state);
    await page.goto("/game/42");
    const copy = page.getByRole("button", { name: "Copy Link" });
    await expect(copy).toBeVisible({ timeout: 15000 });
    await copy.click();
    await expect(page.getByRole("status").filter({ hasText: "Link copied" }).first()).toBeAttached();
    const clipboard = await page.evaluate(() => navigator.clipboard.readText());
    expect(clipboard).toMatch(/\/game\/.+/);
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

  test("deterministic board: following the steps wins in two turns", async ({ page }) => {
    await page.goto("/arcade?tutorial=0&forceNew=true");
    // No welcome slide: straight to inspecting the conveyor tile
    // one step east of the top-left start. Only that tile is
    // highlighted, and incorrect moves cannot be programmed.
    await expect(page.getByText("Inspect the conveyor")).toBeVisible({ timeout: 15000 });
    await expect(page.getByText("Welcome to Robits")).toBeHidden();
    const move = page.getByRole("button", { name: "FORWARD", exact: true });
    await move.tap();
    await expect(page.getByText("Inspect the conveyor")).toBeVisible();
    await page.getByTestId("tile-1-0").tap();
    await expect(page.getByText("Dismiss the inspection")).toBeVisible();
    await expect(page.getByText(/CONVEYOR/)).toBeVisible();
    await page.getByTestId("tile-1-0").tap();
    // Deliberate wrong move, removed by clicking it in the program.
    await expect(page.getByText("Program a wrong move")).toBeVisible();
    await page.getByRole("button", { name: "RIGHT", exact: true }).tap();
    await expect(page.getByText("Remove that move")).toBeVisible();
    await page.getByRole("button", { name: /Turn right, click to remove/ }).tap();
    await expect(page.getByText("Ride the conveyor")).toBeVisible();
    await move.tap();
    await expect(page.getByText("Drive east")).toBeVisible();
    await move.tap();
    await expect(page.getByText(/Your move: Press FORWARD \(1 of 2\)/)).toBeVisible();
    await move.tap();
    await expect(page.getByText("Turn south")).toBeVisible();
    await page.getByRole("button", { name: "RIGHT", exact: true }).tap();
    await expect(page.getByText("Drive south")).toBeVisible();
    await move.tap();
    await expect(page.getByText("Lock with empty slots")).toBeVisible();
    expect(page.url()).toContain("tutorial=8");
    await page.getByRole("button", { name: "LOCK PROGRAM", exact: true }).first().tap();
    // Locking collapses the program panel; the tutorial display
    // hides while the turn plays, then turn 2 begins.
    await expect(page.getByRole("button", { name: "Program: expand programming panel" })).toBeVisible();
    await expect(page.getByText("Turn 2: take the win")).toBeVisible({ timeout: 30000 });
    await move.tap();
    await expect(page.getByText(/Your move: Press FORWARD \(1 of 2\)/)).toBeVisible();
    await move.tap();
    await expect(page.getByText("Lock turn 2")).toBeVisible();
    await page.getByRole("button", { name: "LOCK PROGRAM", exact: true }).first().tap();
    // No closing slide: playback and the win screen finish it.
    await expect(page.getByText(/WINS!/)).toBeVisible({ timeout: 30000 });
    await expect(page.getByText("Lock turn 2")).toBeHidden();
  });
});

test.describe("tutorial route", () => {
  test("/tutorial redirects to the guided arcade tutorial, not a blank page", async ({ page }) => {
    const state = makeState();
    await mockApi(page, state);
    await page.goto("/tutorial");
    await expect(page).toHaveURL(/\/arcade\?tutorial=0/);
    await expect(page.getByTestId("turn-phase").first()).toBeVisible({ timeout: 15000 });
  });
});
