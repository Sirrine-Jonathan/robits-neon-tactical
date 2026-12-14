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
  test("arcade mode offers Save & Exit", async ({ page }) => {
    const state = makeState();
    await mockApi(page, state);
    await page.goto("/arcade?test=true&gridSize=4&coinsToWin=2&botCount=1");

    await page.getByRole("button", { name: /EXIT TO MENU/i }).click();
    await expect(page.getByRole("button", { name: "Save & Exit" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Resume Battle" })).toBeVisible();

    await page.getByRole("button", { name: "Save & Exit" }).click();
    await expect(page).not.toHaveURL(/\/arcade/);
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

    await expect(page.getByText("No active signals detected")).toBeVisible({ timeout: 15000 });

    // A game created by someone else shows up on the next poll.
    state.availableGames = [openGame()];
    await expect(page.getByText("Regression Match")).toBeVisible({ timeout: 15000 });
  });

  test("joining a game confirms and lands in the match room without refresh", async ({ page }) => {
    const state = makeState({ availableGames: [openGame()] });
    await mockApi(page, state);
    await page.goto("/lobby");

    await expect(page.getByText("Regression Match")).toBeVisible({ timeout: 15000 });
    await page.getByRole("button", { name: "JOIN", exact: true }).click();

    await expect(page.getByText("Joined match successfully.")).toBeVisible({ timeout: 15000 });
    await expect(page).toHaveURL(/\/game\/42/);
    await expect(page.getByText("MATCH ROOM")).toBeVisible({ timeout: 15000 });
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
        title: "Match Invite",
        message: "HostBot invited you to Regression Match",
        payload: JSON.stringify({ gameId: 42 }),
        createdAt: new Date().toISOString(),
      },
    ];

    // Arrival toast + unread badge, no refresh.
    await expect(page.getByText("Match Invite")).toBeVisible({ timeout: 15000 });

    // Open the bell (only icon button in the nav with a badge count).
    await page.locator("button:has(svg.lucide-bell)").first().click();
    await page.getByRole("button", { name: /Accept & Join/i }).click();

    await expect(page.getByText("Invite accepted. You joined the match.")).toBeVisible({ timeout: 15000 });
    await expect(page).toHaveURL(/\/game\/42/);
    await expect(page.getByText("MATCH ROOM")).toBeVisible({ timeout: 15000 });
  });
});

test.describe("match room live updates", () => {
  test("new player arrival and game start are visible without refresh", async ({ page }) => {
    const state = makeState({ gameStatus: "waiting", enemyNames: ["HostBot"] });
    await mockApi(page, state);
    await page.goto("/game/42");

    await expect(page.getByText("MATCH ROOM")).toBeVisible({ timeout: 15000 });
    await expect(page.getByText("HostBot")).toBeVisible();

    // Another operator joins; the waiting room updates on its poll.
    state.enemyNames = ["HostBot", "GuestBot"];
    await expect(page.getByText("GuestBot joined the match.")).toBeVisible({ timeout: 15000 });
    await expect(page.getByText("GuestBot", { exact: true })).toBeVisible();

    // Host starts; waiting player transitions with a toast, no refresh.
    state.gameStatus = "active";
    await expect(page.getByText("Battle started!")).toBeVisible({ timeout: 15000 });
    await expect(page.getByText("MATCH ROOM")).toHaveCount(0);
  });
});
test.describe("join failure and invite sending", () => {
  test("failed join toasts the error and stays in the lobby", async ({ page }) => {
    const state = makeState({ availableGames: [openGame()], joinShouldFail: true });
    await mockApi(page, state);
    await page.goto("/lobby");

    await expect(page.getByText("Regression Match")).toBeVisible({ timeout: 15000 });
    await page.getByRole("button", { name: "JOIN", exact: true }).click();

    // Error surfaces as both a toast and an inline lobby banner.
    await expect(
      page.getByRole("region", { name: /Notifications/ }).getByText("Match is full")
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

    await expect(page.getByText("MATCH ROOM")).toBeVisible({ timeout: 15000 });
    await page.getByPlaceholder("Search operator callsign...").fill("Guest");
    await page.getByRole("button", { name: "INVITE", exact: true }).click();

    await expect(page.getByText("Invite sent to GuestBot")).toBeVisible({ timeout: 15000 });
    await expect(page.getByText("Invited: GuestBot")).toBeVisible({ timeout: 15000 });
    expect(state.calls).toContain("invite-player");
  });
});

test.describe("active signals detail", () => {
  test("my active game shows turn, players, coins, locked-in donut and time left", async ({ page }) => {
    const state = makeState({
      myGames: [
        {
          gameId: 42,
          name: "Regression Match",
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

    await expect(page.getByText("Your Active Signals")).toBeVisible({ timeout: 15000 });
    await expect(page.getByText("Turn 3")).toBeVisible();
    await expect(page.getByRole("list").getByText("HostBot", { exact: true })).toBeVisible();
    await expect(page.getByText(/MockRobot \(you\)/)).toBeVisible();
    await expect(page.getByText("Locked in")).toBeVisible();
    await expect(page.getByText("Programming")).toBeVisible();
    await expect(page.getByTestId("locked-in-donut")).toBeVisible();
    await expect(page.getByText("50%")).toBeVisible();
    await expect(page.getByText(/left to lock in/)).toBeVisible();
    await expect(page.getByText("Waiting on your program")).toBeVisible();
  });
});

test.describe("lock program and grid stability", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test("submit button says LOCK PROGRAM and grid size is constant into playback", async ({ page }) => {
    const state = makeState();
    await mockApi(page, state);
    await page.goto("/arcade?test=true&gridSize=4&coinsToWin=2&botCount=1");

    const grid = page.getByTestId("game-grid");
    await expect(grid).toBeVisible({ timeout: 15000 });
    const programmingBox = await grid.boundingBox();
    expect(programmingBox).not.toBeNull();

    // No EXECUTE button anywhere; locking in is the wording.
    await expect(page.getByRole("button", { name: "EXECUTE", exact: true })).toHaveCount(0);
    await page.getByRole("button", { name: /MOVE/ }).click();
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

test.describe("username change", () => {
  test("changes callsign with success announcement", async ({ page }) => {
    const state = makeState();
    await mockApi(page, state);
    await page.goto("/profile");
    await page.getByLabel("New username").fill("Mica");
    await page.getByRole("button", { name: "Change Username" }).click();
    await expect(page.getByText("Your callsign is now Mica.")).toBeVisible({ timeout: 15000 });
    expect(state.calls).toContain("change-username");
  });

  test("taken name is rejected with associated error", async ({ page }) => {
    const state = makeState({ changeUsernameError: "That username is already taken." });
    await mockApi(page, state);
    await page.goto("/profile");
    await page.getByLabel("New username").fill("Enirrisky");
    await page.getByRole("button", { name: "Change Username" }).click();
    await expect(page.getByRole("alert")).toHaveText("That username is already taken.");
  });

  test("cooldown shows next available date and disables the form", async ({ page }) => {
    const state = makeState({
      nextUsernameChangeAt: new Date(Date.now() + 5 * 24 * 3600_000).toISOString(),
    });
    await mockApi(page, state);
    await page.goto("/profile");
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
    await page.getByRole("button", { name: "MOVE", exact: true }).click();
    await expect(page.getByRole("button", { name: /Move North, click to remove/ })).toBeVisible();
    await page.reload();
    await expect(page.getByRole("button", { name: /Move North, click to remove/ })).toBeVisible({ timeout: 15000 });
  });
});

test.describe("friends + rematch", () => {
  test("add a friend from the lobby panel", async ({ page }) => {
    const state = makeState({ recentOpponents: [{ userId: "u-douglas", username: "Douglas" }] });
    await mockApi(page, state);
    await page.goto("/lobby");
    await expect(page.getByRole("heading", { name: "Friends" })).toBeVisible({ timeout: 15000 });
    await expect(page.getByText("Douglas")).toBeVisible();
    await page.getByLabel("Friend callsign").fill("Enirrisky");
    await page.getByRole("button", { name: "Add", exact: true }).click();
    await expect(page.getByRole("button", { name: "Remove Enirrisky from friends" })).toBeVisible({ timeout: 15000 });
    expect(state.calls).toContain("friends-add");
  });

  test("rematch lobby shows opt-in status and opt-in works", async ({ page }) => {
    const state = makeState({
      gameStatus: "waiting",
      rematch: { of: 41, optIns: ["host-user"], playerUserIds: ["host-user", "mock-user"] },
    });
    await mockApi(page, state);
    await page.goto("/game/42");
    await expect(page.getByText(/Rematch lobby/)).toBeVisible({ timeout: 15000 });
    await expect(page.getByText("OPTED IN")).toBeVisible();
    await expect(page.getByText("NOT IN YET")).toBeVisible();
    await page.getByRole("button", { name: "Opt in to rematch" }).click();
    await expect(page.getByText("OPTED IN")).toHaveCount(2, { timeout: 15000 });
    expect(state.calls).toContain("rematch-opt-in");
  });
});
