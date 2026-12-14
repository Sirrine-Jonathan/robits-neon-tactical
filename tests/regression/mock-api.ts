import type { Page } from "@playwright/test";

/**
 * Mocked-API fixtures for the PR regression suite.
 *
 * These specs run against a locally built frontend (vite preview) with
 * every `/.netlify/functions/*` call intercepted, so they need no
 * database, no secrets, and can never write to production. They guard
 * the UI behaviors that regressed in Dec 2026: refresh-required lobby /
 * invite / notification / game-start flows and Save & Exit leaking
 * into multiplayer.
 *
 * Full-stack coverage (real auth, real DB, turn execution) lives in the
 * existing specs under tests/ and runs in CI only when an ephemeral
 * Neon branch is available (see .github/workflows/pr-e2e.yml).
 */

export interface MockState {
  availableGames: any[];
  myGames: any[];
  notifications: any[];
  /** gameStatus returned by get-game-state; mutate mid-test to simulate polls. */
  gameStatus: string;
  /** Enemy names in the mocked battle; mutate to simulate a player joining. */
  enemyNames: string[];
  joinShouldFail: boolean;
  calls: string[];
}

export const makeState = (overrides: Partial<MockState> = {}): MockState => ({
  availableGames: [],
  myGames: [],
  notifications: [],
  gameStatus: "waiting",
  enemyNames: ["HostBot"],
  joinShouldFail: false,
  calls: [],
  ...overrides,
});

export const openGame = (overrides: Record<string, any> = {}) => ({
  gameId: 42,
  name: "Regression Match",
  status: "waiting",
  playersCount: 1,
  maxPlayers: 4,
  hostName: "HostBot",
  ...overrides,
});

const robot = (id: string, name: string, role: string, x: number) => ({
  id,
  name,
  role,
  team: role === "PLAYER_1" ? "PLAYER" : "ENEMY",
  position: { x, y: x },
  facing: 0,
  coins: 0,
  currentHp: 100,
  maxHp: 100,
  color: role === "PLAYER_1" ? "cyan" : "red",
  skipCommandFlag: false,
});

const battleState = (state: MockState) => ({
  gridSize: 12,
  coinsToWin: 10,
  turnSequencing: "SEQUENTIAL",
  turn: "PLAYER",
  phase: "PROGRAMMING",
  isThinking: false,
  walls: [],
  coins: [],
  hazards: [],
  turnCount: 1,
  playerRobot: robot("p1", "MockRobot", "PLAYER_2", 1),
  enemies: state.enemyNames.map((name, i) =>
    robot(`e${i}`, name, i === 0 ? "PLAYER_1" : `PLAYER_${i + 2}`, 3 + i)
  ),
});

const json = (route: any, body: any, status = 200) =>
  route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });

/** Seed a fake session and intercept every backend function call. */
export async function mockApi(page: Page, state: MockState) {
  await page.addInitScript(() => {
    localStorage.setItem("authToken", "regression-test-token");
  });

  await page.route("**/.netlify/functions/**", async (route) => {
    const url = new URL(route.request().url());
    const fn = url.pathname.split("/").pop() || "";
    state.calls.push(fn);

    switch (fn) {
      case "auth-sync":
        return json(route, {
          user: {
            userId: "mock-user-1",
            username: "MockRobot",
            email: "mock@robits.test",
            isPremiumUser: false,
          },
        });
      case "list-games":
        return json(route, {
          availableGames: state.availableGames,
          myGames: state.myGames,
        });
      case "get-notifications":
        return json(route, { notifications: state.notifications });
      case "dismiss-notification":
        return json(route, { success: true });
      case "join-game":
        return state.joinShouldFail
          ? json(route, { message: "Match is full" }, 409)
          : json(route, { success: true });
      case "create-game":
        return json(route, { gameId: 42 });
      case "start-game":
        state.gameStatus = "active";
        return json(route, { success: true });
      case "leave-game":
        return json(route, { success: true });
      case "invite-player":
        return json(route, { success: true });
      case "search-users":
        return json(route, { users: [] });
      case "check-survey-status":
        return json(route, { completed: true });
      case "get-profile-stats":
        return json(route, { gamesPlayed: 0, wins: 0, coinsCollected: 0 });
      case "submit-moves":
        return json(route, { success: true, turnExecuted: false });
      default:
        if (url.pathname.includes("/get-game-state/")) {
          return json(route, {
            gameStatus: state.gameStatus,
            gameName: "Regression Match",
            gameState: battleState(state),
            executionLog: [],
            history: [],
            hasLockedMoves: false,
            lockedMoves: null,
            playerLockStatus: [],
            outstandingInvites: [],
          });
        }
        if (url.pathname.includes("/get-game-info/")) {
          return json(route, {
            status: state.gameStatus,
            name: "Regression Match",
            players: [{ username: "HostBot" }],
          });
        }
        // Unknown function: fail loudly in the test output rather than
        // silently hitting a real backend.
        return json(route, { message: `Unmocked function: ${fn}` }, 501);
    }
  });
}
