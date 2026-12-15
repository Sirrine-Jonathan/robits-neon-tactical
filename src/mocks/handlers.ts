import { http, HttpResponse } from "msw";

/**
 * Shared MSW handlers for every `/.netlify/functions/*` endpoint the
 * frontend calls. One definition, three consumers:
 *
 * - `src/mocks/browser.ts`  - service worker for `vite dev`
 * - `src/mocks/node.ts`     - setupServer for Vitest unit tests
 * - `tests/regression/`     - Playwright regression suite, which runs
 *   these handlers in the Node test process (see mock-api.ts there)
 *   so each test owns a mutable state object it can change mid-test
 *   to simulate polling updates (new games, invites, game start).
 *
 * Masks use a leading `*` so they match absolute request URLs in Node
 * as well as relative ones in the browser worker.
 */

const FN = "*/.netlify/functions";

export interface MockApiState {
  availableGames: any[];
  myGames: any[];
  notifications: any[];
  outstandingInvites: any[];
  searchUsers: any[];
  /** gameStatus returned by get-game-state; mutate to simulate polls. */
  gameStatus: string;
  /** Enemy names in the mocked battle; mutate to simulate joins. */
  enemyNames: string[];
  joinShouldFail: boolean;
  /** Error message the change-username mock returns, or null for success. */
  changeUsernameError: string | null;
  nextUsernameChangeAt: string | null;
  friends: any[];
  recentOpponents: any[];
  /** Rematch info returned by get-game-state, or null. */
  rematch: any;
  /** Error message submit-moves returns, or null for success. */
  submitMovesError: string | null;
  /** Make the mocked player the host (PLAYER_1). */
  playerIsHost: boolean;
  playerCoins: number;
  enemyCoins: number;
  turnCount: number;
  spectator: any;
  /** Function names called, in order (asserted on by tests). */
  calls: string[];
}

export const createMockState = (
  overrides: Partial<MockApiState> = {}
): MockApiState => ({
  availableGames: [],
  myGames: [],
  notifications: [],
  outstandingInvites: [],
  searchUsers: [],
  gameStatus: "waiting",
  enemyNames: ["HostBot"],
  joinShouldFail: false,
  changeUsernameError: null,
  nextUsernameChangeAt: null,
  friends: [],
  recentOpponents: [],
  rematch: null,
  submitMovesError: null,
  playerIsHost: false,
  playerCoins: 0,
  enemyCoins: 0,
  turnCount: 1,
  spectator: null,
  calls: [],
  ...overrides,
});

const robot = (id: string, name: string, role: string, x: number, userId?: string, coins = 0) => ({
  id,
  userId: userId || `user-${id}`,
  name,
  role,
  team: role === "PLAYER_1" ? "PLAYER" : "ENEMY",
  position: { x, y: x },
  facing: 0,
  coins,
  currentHp: 100,
  maxHp: 100,
  color: role === "PLAYER_1" ? "cyan" : "red",
  skipCommandFlag: false,
});

const battleState = (state: MockApiState) => ({
  gridSize: 12,
  coinsToWin: 10,
  turnSequencing: "SEQUENTIAL",
  turn: "PLAYER",
  phase: "PROGRAMMING",
  isThinking: false,
  walls: [],
  coins: [],
  hazards: [],
  turnCount: state.turnCount,
  playerRobot: robot("p1", "MockRobot", state.playerIsHost ? "PLAYER_1" : "PLAYER_2", 1, "mock-user", state.playerCoins),
  enemies: state.enemyNames.map((name, i) =>
    robot(`e${i}`, name, state.playerIsHost ? `PLAYER_${i + 2}` : i === 0 ? "PLAYER_1" : `PLAYER_${i + 2}`, 3 + i, i === 0 ? "host-user" : undefined, state.enemyCoins)
  ),
});

export function createHandlers(state: MockApiState) {
  const track = (name: string) => state.calls.push(name);

  return [
    http.post(`${FN}/auth-sync`, () => {
      track("auth-sync");
      return HttpResponse.json({
        user: {
          userId: "mock-user-1",
          username: "MockRobot",
          email: "mock@robits.test",
          isPremiumUser: false,
        },
      });
    }),

    http.get(`${FN}/list-games`, () => {
      track("list-games");
      return HttpResponse.json({
        availableGames: state.availableGames,
        myGames: state.myGames,
      });
    }),

    http.post(`${FN}/create-game`, () => {
      track("create-game");
      return HttpResponse.json({ gameId: 42 });
    }),

    http.post(`${FN}/join-game`, () => {
      track("join-game");
      return state.joinShouldFail
        ? HttpResponse.json({ message: "Match is full" }, { status: 409 })
        : HttpResponse.json({ success: true });
    }),

    http.post(`${FN}/leave-game`, () => {
      track("leave-game");
      return HttpResponse.json({ success: true });
    }),

    http.post(`${FN}/start-game`, () => {
      track("start-game");
      state.gameStatus = "active";
      return HttpResponse.json({ success: true });
    }),

    http.post(`${FN}/terminate-game`, () => {
      track("terminate-game");
      return HttpResponse.json({ success: true });
    }),

    http.post(`${FN}/invite-player`, async ({ request }) => {
      track("invite-player");
      const body: any = await request.json().catch(() => ({}));
      // get-game-state returns outstandingInvites as username strings.
      const username =
        body?.username ??
        state.searchUsers.find((u) => u.userId === body?.targetUserId)
          ?.username ??
        "GuestBot";
      if (!state.outstandingInvites.includes(username)) {
        state.outstandingInvites = [...state.outstandingInvites, username];
      }
      return HttpResponse.json({ success: true });
    }),

    http.get(`${FN}/search-users`, () => {
      track("search-users");
      return HttpResponse.json({ users: state.searchUsers });
    }),

    http.get(`${FN}/get-notifications`, () => {
      track("get-notifications");
      return HttpResponse.json({ notifications: state.notifications });
    }),

    http.post(`${FN}/dismiss-notification`, async ({ request }) => {
      track("dismiss-notification");
      const body: any = await request.json().catch(() => ({}));
      const id = body?.notificationId ?? body?.id;
      if (id !== undefined) {
        state.notifications = state.notifications.filter((n) => n.id !== id);
      }
      return HttpResponse.json({ success: true });
    }),

    http.get(`${FN}/get-game-state/:id`, () => {
      track("get-game-state");
      if (state.spectator) return HttpResponse.json(state.spectator);
      return HttpResponse.json({
        gameStatus: state.gameStatus,
        gameId: 42,
        publicId: "AbC123xYz9Qq",
        gameName: "Regression Match",
        gameState: battleState(state),
        executionLog: [],
        history: [],
        hasLockedMoves: false,
        lockedMoves: null,
        playerLockStatus: [],
        outstandingInvites: state.outstandingInvites,
        maxPlayers: 4,
        rematch: state.rematch,
      });
    }),

    http.get(`${FN}/get-game-info/:id`, () => {
      track("get-game-info");
      return HttpResponse.json({
        status: state.gameStatus,
        name: "Regression Match",
        players: [{ username: "HostBot" }],
      });
    }),

    http.post(`${FN}/submit-moves`, () => {
      track("submit-moves");
      if (state.submitMovesError) {
        return HttpResponse.json({ message: state.submitMovesError }, { status: 409 });
      }
      if (state.gameStatus !== "active") {
        return HttpResponse.json(
          { message: "The battle has not started yet. Programs can be locked once it starts." },
          { status: 409 }
        );
      }
      return HttpResponse.json({ success: true, turnExecuted: false });
    }),

    http.post(`${FN}/change-username`, async ({ request }) => {
      track("change-username");
      const body: any = await request.json().catch(() => ({}));
      if (state.changeUsernameError) {
        return HttpResponse.json(
          { message: state.changeUsernameError, nextChangeAt: state.nextUsernameChangeAt },
          { status: state.changeUsernameError.includes("again on") ? 429 : 409 }
        );
      }
      return HttpResponse.json({
        message: "Username updated.",
        username: body?.username,
        nextChangeAt: new Date(Date.now() + 10 * 24 * 3600_000).toISOString(),
      });
    }),

    http.get(`${FN}/get-singleplayer-game`, () => {
      track("get-singleplayer-game");
      return HttpResponse.json({ exists: false });
    }),

    http.get(`${FN}/check-survey-status`, () => {
      track("check-survey-status");
      return HttpResponse.json({ completed: true });
    }),

    http.get(`${FN}/get-profile-stats`, () => {
      track("get-profile-stats");
      return HttpResponse.json({
        username: "MockRobot",
        joinedAt: new Date().toISOString(),
        nextUsernameChangeAt: state.nextUsernameChangeAt,
        stats: { totalGames: 0, gamesWon: 0, activeGamesCount: 0 },
        gameHistory: [],
      });
    }),

    http.get(`${FN}/friends`, () => {
      track("friends");
      return HttpResponse.json({ friends: state.friends, recentOpponents: state.recentOpponents });
    }),

    http.post(`${FN}/friends`, async ({ request }) => {
      track("friends-add");
      const body: any = await request.json().catch(() => ({}));
      const friend = { userId: `u-${body?.username}`, username: body?.username };
      if (!state.friends.some((f) => f.username === friend.username)) {
        state.friends = [...state.friends, friend];
      }
      return HttpResponse.json({ friend });
    }),

    http.delete(`${FN}/friends`, async ({ request }) => {
      track("friends-remove");
      const body: any = await request.json().catch(() => ({}));
      state.friends = state.friends.filter((f) => f.userId !== body?.friendId);
      return HttpResponse.json({ removed: true });
    }),

    http.post(`${FN}/create-rematch`, async ({ request }) => {
      track("create-rematch");
      const body: any = await request.json().catch(() => ({}));
      // Mirror server: publicId strings resolve, NaN/null does not.
      if (body?.gameId == null || Number.isNaN(body.gameId)) {
        return HttpResponse.json({ message: "Game not found." }, { status: 404 });
      }
      if (state.rematch && state.gameStatus === "waiting") {
        return HttpResponse.json({ gameId: 99, publicId: "RematchPubId1", rematchOf: 42, existing: true });
      }
      state.gameStatus = "waiting";
      state.playerIsHost = true;
      state.playerCoins = 0;
      state.enemyCoins = 0;
      state.turnCount = 1;
      state.rematch = { of: 42, optIns: ["mock-user"], playerUserIds: ["mock-user", "host-user"] };
      state.notifications = [...state.notifications, {
        id: 900, type: "rematch_invite", title: "Rematch?",
        message: "MockRobot wants a rematch. Opt in to play.",
        payload: JSON.stringify({ gameId: 99, rematchOf: 42 }),
        createdAt: new Date().toISOString(),
      }];
      return HttpResponse.json({ gameId: 99, publicId: "RematchPubId1", rematchOf: 42 }, { status: 201 });
    }),

    http.post(`${FN}/rematch-opt-in`, () => {
      track("rematch-opt-in");
      let started = state.gameStatus === "active";
      if (state.rematch) {
        const optIns = [...new Set([...(state.rematch.optIns || []), "mock-user"])];
        state.rematch = { ...state.rematch, optIns };
        const everyone = state.rematch.playerUserIds || [];
        if (!started && everyone.length >= 2 && everyone.every((id: string) => optIns.includes(id))) {
          state.gameStatus = "active";
          started = true;
        }
      }
      return HttpResponse.json({ optedIn: true, started, optIns: state.rematch?.optIns || [] });
    }),

    // Anything else fails loudly instead of silently reaching a real
    // backend; add a handler above when the app grows a new function.
    http.all(`${FN}/*`, ({ request }) => {
      const fn = new URL(request.url).pathname.split("/").pop() || "";
      track(fn);
      return HttpResponse.json(
        { message: `Unmocked function: ${fn}` },
        { status: 501 }
      );
    }),
  ];
}

/** Default handlers for `vite dev` and Vitest (see browser.ts/node.ts). */
export const handlers = createHandlers(
  createMockState({
    availableGames: [
      {
        gameId: 1,
        name: "Practice Match",
        hostName: "System",
        playersCount: 1,
        maxPlayers: 4,
        status: "waiting",
        currentTurn: 1,
        players: [
          { username: "System", coins: 0, hasLockedMoves: false },
        ],
        lockedCount: 0,
        turnDeadlineAt: null,
      },
    ],
    gameStatus: "active",
  })
);
