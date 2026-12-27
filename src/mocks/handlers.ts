import { http, HttpResponse } from "msw";
import { CURRENT_CHANGELOG_VERSION } from "../changelog";
import { GAME_DEFAULTS } from "../game/defaults";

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
  /** Relationship returned for another operator's profile, or null. */
  profileRelationship: any;
  /** Users the mocked viewer has blocked. */
  blockedUsers: any[];
  /** Stats/history for another operator's full profile. */
  profileTotalGames: number;
  profileHistory: any[];
  /** Play again info returned by get-game-state, or null. */
  rematch: any;
  /** Error message submit-moves returns, or null for success. */
  submitMovesError: string | null;
  /** Make the mocked player the host (PLAYER_1). */
  playerIsHost: boolean;
  playerCoins: number;
  enemyCoins: number;
  turnCount: number;
  spectator: any;
  /** Profile image fields returned by get-profile-stats / upload. */
  avatarUrl: string | null;
  patternUrl: string | null;
  patternPreset: string | null;
  robotShape: string | null;
  patternScale: number | null;
  patternBg: string | null;
  patternFg: string | null;
  /** Per-request upload-profile-image delays (ms), consumed in order. */
  uploadDelaysMs: number[];
  /** Delay for list-games (ms), to observe loading states. */
  listGamesDelayMs: number;
  /** Error message upload-profile-image returns, or null for success. */
  uploadProfileImageError: string | null;
  /** Preset pattern on the mocked player's robot, or null. */
  playerPatternPreset: string | null;
  /** False simulates pre-migration DB (no profile-image columns). */
  profileImageDbAvailable: boolean;
  emailUpdatesEnabled: boolean;
  /** "device" simulates the pre-migration fallback. */
  emailSettingsStored: "server" | "device";
  /** Account unlock gate/entitlement for the mocked user. */
  unlockGateEnabled: boolean;
  accountUnlocked: boolean;
  unlockCheckoutConfigured: boolean;
  /** Invite codes the mock has issued (plaintext, test-only). */
  issuedInviteCodes: string[];
  redeemedInviteCodes: string[];
  /** True simulates the Enirrisky admin account for invite issuing. */
  isAdminUser: boolean;
  /** True after the mocked delete-account endpoint succeeds. */
  accountDeleted: boolean;
  /** Challenge view returned by get-challenge; null simulates 404. */
  challenge: any;
  /** HTTP status accept-challenge should fail with, or null. */
  challengeAcceptErrorStatus: number | null;
  /**
   * What's new version the mocked user last dismissed; null
   * simulates a pre-feature account. Defaults to current so the
   * modal stays out of unrelated tests.
   */
  lastSeenChangelogVersion: number | null;
  /** Function names called, in order (asserted on by tests). */
  calls: string[];
}


export const mockChallenge = (overrides: Record<string, any> = {}) => ({
  id: "MockChallenge1",
  kind: "arcade",
  source: "results",
  status: "open",
  expiresAt: new Date(Date.now() + 7 * 24 * 3600_000).toISOString(),
  createdAt: new Date().toISOString(),
  targetGamePublicId: null,
  targetGameStatus: null,
  seatsOpen: null,
  acceptedByYou: false,
  isYours: false,
  snapshot: {
    battle: {
      gridSize: 4, coinsToWin: 2, turn: "PLAYER", phase: "PROGRAMMING",
      isThinking: false, turnCount: 5, turnSequencing: "INTERLEAVED",
      specialMoves: [],
      cardHandSize: 3,
      walls: [{ x: 1, y: 1 }], coins: [{ x: 2, y: 2 }],
      hazards: [{ type: "SLICK", pos: { x: 3, y: 1 } }],
      bullets: [], mines: [],
      playerRobot: {
        id: "player-challenger", name: "Challenger", team: "PLAYER",
        position: { x: 0, y: 0 }, facing: 1, coins: 2, currentHp: 100,
        maxHp: 100, color: "cyan", skipCommandFlag: false, isBot: false,
      },
      enemies: [{
        id: "bot-0", name: "SIGMA", team: "ENEMY",
        position: { x: 3, y: 3 }, facing: 3, coins: 1, currentHp: 100,
        maxHp: 100, color: "fuchsia", skipCommandFlag: false, isBot: true,
        botPersonality: "hunter",
      }],
    },
    standings: [
      { name: "Challenger", coins: 2, isBot: false, isChallenger: true },
      { name: "SIGMA", coins: 1, isBot: true, isChallenger: false },
    ],
    winnerName: "Challenger",
    targetScore: 2,
    challengerName: "Challenger",
    challengerIsBot: false,
    turns: 5,
    setupLine: "4x4 arena · first to 2 coins · hazards: slick · constants: Left, Forward, Right, Stay · card hand: 3",
  },
  ...overrides,
});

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
  profileRelationship: null,
  blockedUsers: [],
  profileTotalGames: 0,
  profileHistory: [],
  rematch: null,
  submitMovesError: null,
  playerIsHost: false,
  playerCoins: 0,
  enemyCoins: 0,
  turnCount: 1,
  spectator: null,
  avatarUrl: null,
  patternUrl: null,
  patternPreset: null,
  robotShape: null,
  patternScale: null,
  patternBg: null,
  patternFg: null,
  uploadDelaysMs: [],
  listGamesDelayMs: 0,
  uploadProfileImageError: null,
  playerPatternPreset: null,
  profileImageDbAvailable: true,
  emailUpdatesEnabled: false,
  emailSettingsStored: "server",
  unlockGateEnabled: false,
  accountUnlocked: true,
  unlockCheckoutConfigured: true,
  issuedInviteCodes: [],
  redeemedInviteCodes: [],
  isAdminUser: false,
  accountDeleted: false,
  challenge: mockChallenge(),
  challengeAcceptErrorStatus: null,
  lastSeenChangelogVersion: CURRENT_CHANGELOG_VERSION,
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
  turnSequencing: "INTERLEAVED",
  specialMoves: [],
  cardHandSize: 3,
  enabledCards: [...GAME_DEFAULTS.enabledCards],
  turn: "PLAYER",
  phase: "PROGRAMMING",
  isThinking: false,
  walls: [],
  coins: [],
  hazards: [],
  turnCount: state.turnCount,
  playerRobot: {
    ...robot("p1", "MockRobot", state.playerIsHost ? "PLAYER_1" : "PLAYER_2", 1, "mock-user", state.playerCoins),
    patternPreset: state.playerPatternPreset,
    cardHand: [
      { id: "mock-card-1", type: "CARD_DOUBLE_FORWARD" },
      { id: "mock-card-2", type: "CARD_U_TURN" },
      { id: "mock-card-3", type: "CARD_U_TURN" },
    ],
    cardCount: 3,
  },
  enemies: state.enemyNames.map((name, i) => ({
    ...robot(`e${i}`, name, state.playerIsHost ? `PLAYER_${i + 2}` : i === 0 ? "PLAYER_1" : `PLAYER_${i + 2}`, 3 + i, i === 0 ? "host-user" : undefined, state.enemyCoins),
    cardCount: 3,
  })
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
          accountUnlocked: state.accountUnlocked,
          unlockGateEnabled: state.unlockGateEnabled,
          lastSeenChangelogVersion: state.lastSeenChangelogVersion,
          changelogVersion: CURRENT_CHANGELOG_VERSION,
          // DB robot appearance (source of truth signed in).
          patternPreset: state.patternPreset,
          robotShape: state.robotShape,
          patternScale: state.patternScale,
          patternBg: state.patternBg,
          patternFg: state.patternFg,
          appearanceAvailable: state.profileImageDbAvailable,
        },
      });
    }),

    http.post(`${FN}/changelog-seen`, async ({ request }) => {
      track("changelog-seen");
      const body: any = await request.json().catch(() => ({}));
      if (typeof body?.version === "number") {
        state.lastSeenChangelogVersion = Math.max(
          state.lastSeenChangelogVersion ?? 0,
          Math.min(body.version, CURRENT_CHANGELOG_VERSION)
        );
      }
      return HttpResponse.json({
        marked: true,
        lastSeenChangelogVersion: state.lastSeenChangelogVersion,
      });
    }),

    http.get(`${FN}/list-games`, async () => {
      track("list-games");
      if (state.listGamesDelayMs > 0) {
        await new Promise((r) => setTimeout(r, state.listGamesDelayMs));
      }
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
        ? HttpResponse.json({ message: "Game is full" }, { status: 409 })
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

    http.post(`${FN}/manage-bots`, () => {
      track("manage-bots");
      return HttpResponse.json({ success: true, humanCount: 1, botCount: 1 });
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

    http.get(`${FN}/api-tokens`, () => {
      track("api-tokens");
      return HttpResponse.json({ tokens: [] });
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
        gameName: "Regression Game",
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
        name: "Regression Game",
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

    http.get(`${FN}/get-profile-stats`, ({ request }) => {
      track("get-profile-stats");
      const username = new URL(request.url).searchParams.get("username");
      const isOther = !!username && username !== "MockRobot";
      const relationship = isOther
        ? state.profileRelationship ?? {
            userId: `u-${username}`,
            isFriend: state.friends.some((f) => f.username === username),
            blockedByYou: state.blockedUsers.some((u) => u.username === username),
            simplified: state.blockedUsers.some((u) => u.username === username),
          }
        : null;
      const simplified = !!relationship?.simplified;
      return HttpResponse.json({
        username: isOther ? username : "MockRobot",
        joinedAt: new Date().toISOString(),
        nextUsernameChangeAt: state.nextUsernameChangeAt,
        relationship,
        stats: simplified
          ? { totalGames: 0, gamesWon: 0, activeGamesCount: 0 }
          : { totalGames: isOther ? state.profileTotalGames : 0, gamesWon: 0, activeGamesCount: 0 },
        gameHistory: simplified ? [] : isOther ? state.profileHistory : [],
        avatarUrl: state.profileImageDbAvailable ? state.avatarUrl : null,
        patternUrl: state.profileImageDbAvailable ? state.patternUrl : null,
        patternPreset: state.profileImageDbAvailable ? state.patternPreset : null,
        robotShape: state.profileImageDbAvailable ? state.robotShape : null,
        patternScale: state.patternScale,
        patternBg: state.patternBg,
        patternFg: state.patternFg,
        profileImageColumnsAvailable: state.profileImageDbAvailable,
      });
    }),

    http.post(`${FN}/upload-profile-image`, async ({ request }) => {
      track("upload-profile-image");
      const body: any = await request.json().catch(() => ({}));
      const delayMs = state.uploadDelaysMs.shift() ?? 0;
      if (delayMs > 0) await new Promise((r) => setTimeout(r, delayMs));
      if (state.uploadProfileImageError) {
        return HttpResponse.json(
          { message: state.uploadProfileImageError },
          { status: 503 }
        );
      }
      // 1x1 transparent PNG stand-in for the presigned S3 URL.
      const mockUrl =
        "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8Xw8AAwMCAO+ip1sAAAAASUVORK5CYII=";
      if (!state.profileImageDbAvailable && !(body?.kind === "pattern" && (body?.presetId || body?.clear))) {
        return HttpResponse.json(
          { message: "Image uploads are not enabled yet. Preset patterns still work and are saved on this device." },
          { status: 503 }
        );
      }
      if (!state.profileImageDbAvailable) {
        // Pre-migration: preset/clear succeed as device-local only.
        return HttpResponse.json({
          kind: body?.kind, avatarUrl: null, patternUrl: null,
          patternPreset: body?.presetId ?? null, stored: "device",
        });
      }
      if (body?.kind === "shape" && body?.shapeId) {
        state.robotShape = body.shapeId;
      } else if (body?.kind === "patternStyle") {
        state.patternScale = body.patternScale ?? null;
        state.patternBg = body.patternBg ?? null;
        state.patternFg = body.patternFg ?? null;
      } else if (body?.clear) {
        if (body.kind === "avatar") state.avatarUrl = null;
        else { state.patternUrl = null; state.patternPreset = null; }
      } else if (body?.kind === "pattern" && body?.presetId) {
        state.patternPreset = body.presetId;
        state.patternUrl = null;
      } else if (body?.kind === "avatar") {
        state.avatarUrl = mockUrl;
      } else if (body?.kind === "pattern") {
        state.patternUrl = mockUrl;
        state.patternPreset = null;
      }
      return HttpResponse.json({
        kind: body?.kind,
        avatarUrl: state.avatarUrl,
        patternUrl: state.patternUrl,
        patternPreset: state.patternPreset,
        robotShape: state.robotShape,
        patternScale: state.patternScale,
        patternBg: state.patternBg,
        patternFg: state.patternFg,
        stored: "database",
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

    http.get(`${FN}/blocks`, () => {
      track("blocks");
      return HttpResponse.json({ blocked: state.blockedUsers });
    }),

    http.post(`${FN}/blocks`, async ({ request }) => {
      track("blocks-add");
      const body: any = await request.json().catch(() => ({}));
      const user = {
        userId: body?.userId ?? `u-${body?.username}`,
        username: body?.username ?? String(body?.userId ?? "").replace(/^u-/, ""),
      };
      if (!state.blockedUsers.some((u) => u.userId === user.userId)) {
        state.blockedUsers = [...state.blockedUsers, user];
      }
      // Blocking removes friendship both ways (server behavior).
      state.friends = state.friends.filter((f) => f.userId !== user.userId);
      if (state.profileRelationship) {
        state.profileRelationship = {
          ...state.profileRelationship,
          isFriend: false,
          blockedByYou: true,
          simplified: true,
        };
      }
      return HttpResponse.json({ blocked: true, user });
    }),

    http.delete(`${FN}/blocks`, async ({ request }) => {
      track("blocks-remove");
      const body: any = await request.json().catch(() => ({}));
      const userId = body?.userId ?? `u-${body?.username}`;
      state.blockedUsers = state.blockedUsers.filter((u) => u.userId !== userId);
      if (state.profileRelationship) {
        state.profileRelationship = {
          ...state.profileRelationship,
          blockedByYou: false,
          simplified: false,
        };
      }
      return HttpResponse.json({ blocked: false, user: { userId } });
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
        id: 900, type: "rematch_invite", title: "Play again?",
        message: "MockRobot wants to play again. Opt in to play.",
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

    http.get(`${FN}/push-subscriptions`, () => {
      track("push-subscriptions");
      return HttpResponse.json({
        vapidPublicKey: null, configured: false, enabled: true, preferences: {},
      });
    }),

    http.post(`${FN}/push-subscriptions`, async () => {
      track("push-subscribe");
      return HttpResponse.json({ configured: false, enabled: true, preferences: {} });
    }),

    http.put(`${FN}/push-subscriptions`, async ({ request }) => {
      track("push-preferences-save");
      const body: any = await request.json().catch(() => ({}));
      return HttpResponse.json({
        configured: false, enabled: body?.enabled !== false,
        preferences: body?.preferences || {},
      });
    }),

    http.delete(`${FN}/push-subscriptions`, async () => {
      track("push-unsubscribe");
      return HttpResponse.json({ removed: true });
    }),

    http.get(`${FN}/email-settings`, () => {
      track("email-settings");
      return HttpResponse.json({
        emailUpdatesEnabled: state.emailSettingsStored === "server" ? state.emailUpdatesEnabled : false,
        stored: state.emailSettingsStored,
      });
    }),

    http.post(`${FN}/email-settings`, async ({ request }) => {
      track("email-settings-save");
      const body: any = await request.json().catch(() => ({}));
      if (state.emailSettingsStored === "server") {
        state.emailUpdatesEnabled = body?.emailUpdatesEnabled === true;
      }
      return HttpResponse.json({
        emailUpdatesEnabled: body?.emailUpdatesEnabled === true,
        stored: state.emailSettingsStored,
      });
    }),

    http.post(`${FN}/change-email`, async ({ request }) => {
      track("change-email");
      const body: any = await request.json().catch(() => ({}));
      if (body?.action === "confirm") {
        return HttpResponse.json({ ok: true, email: "new@example.com", emailVerified: true });
      }
      return HttpResponse.json({ ok: true, message: "Code sent." });
    }),

    http.get(`${FN}/account-unlock`, () => {
      track("account-unlock-status");
      return HttpResponse.json({
        gateEnabled: state.unlockGateEnabled,
        schemaAvailable: true,
        unlocked: !state.unlockGateEnabled || state.accountUnlocked,
        source: state.accountUnlocked ? "grandfathered" : null,
        priceLabel: "$1.99",
        checkoutConfigured: state.unlockCheckoutConfigured,
        testMode: true,
        isAdmin: state.isAdminUser,
        invites: state.isAdminUser
          ? {
              issued: state.issuedInviteCodes.length,
              codes: state.issuedInviteCodes.map((c) => ({
                last4: c.slice(-4),
                createdAt: new Date().toISOString(),
                redeemedAt: state.redeemedInviteCodes.includes(c)
                  ? new Date().toISOString()
                  : null,
              })),
            }
          : null,
      });
    }),

    http.post(`${FN}/account-unlock`, async ({ request }) => {
      const body: any = await request.json().catch(() => ({}));
      if (body?.action === "checkout") {
        track("account-unlock-checkout");
        if (state.accountUnlocked) return HttpResponse.json({ alreadyUnlocked: true });
        if (!state.unlockCheckoutConfigured) {
          return HttpResponse.json(
            { message: "Checkout is not configured yet.", code: "checkout_not_configured" },
            { status: 503 }
          );
        }
        return HttpResponse.json({ url: "https://checkout.stripe.test/session", testMode: true });
      }
      if (body?.action === "redeem") {
        track("account-unlock-redeem");
        const code = String(body?.code || "");
        if (!/^ROBIT-[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4}$/.test(code) || state.redeemedInviteCodes.includes(code)) {
          return HttpResponse.json(
            { message: "That invite code is not available. It may already have been used.", code: "invite_unavailable" },
            { status: 400 }
          );
        }
        state.redeemedInviteCodes = [...state.redeemedInviteCodes, code];
        state.accountUnlocked = true;
        return HttpResponse.json({ unlocked: true, alreadyUnlocked: false });
      }
      if (body?.action === "issue-invites") {
        track("account-unlock-issue-invites");
        if (!state.isAdminUser) {
          return HttpResponse.json(
            { message: "Only the Robits admin can issue invite codes.", code: "admin_only" },
            { status: 403 }
          );
        }
        const count = Math.min(50, Math.max(1, Math.floor(Number(body?.count)) || 5));
        const fresh: string[] = [];
        for (let i = 0; i < count; i++) {
          const n = state.issuedInviteCodes.length + fresh.length;
          fresh.push(`ROBIT-MOCK-${"ABCDEFGH"[n % 8].repeat(4)}-COD${"ABCDEFGH"[Math.floor(n / 8) % 8]}`);
        }
        state.issuedInviteCodes = [...state.issuedInviteCodes, ...fresh];
        return HttpResponse.json({
          codes: fresh,
          invites: { issued: state.issuedInviteCodes.length, codes: [] },
        });
      }
      return HttpResponse.json({ message: "Unknown action." }, { status: 400 });
    }),

    http.post(`${FN}/delete-account`, async ({ request }) => {
      track("delete-account");
      const body: any = await request.json().catch(() => ({}));
      if (body?.confirmUsername !== "MockRobot") {
        return HttpResponse.json(
          {
            message: "Type your exact callsign to confirm account deletion.",
            code: "confirmation_mismatch",
          },
          { status: 400 }
        );
      }
      state.accountDeleted = true;
      return HttpResponse.json({ deleted: true });
    }),


    http.post(`${FN}/create-challenge`, async ({ request }) => {
      track("create-challenge");
      const body: any = await request.json().catch(() => ({}));
      const challenge = mockChallenge({
        kind: body?.kind === "multiplayer" ? "multiplayer" : "arcade",
        source: body?.source || "results",
        isYours: true,
        targetGamePublicId: body?.kind === "multiplayer" ? "ChallengeGame1" : null,
        targetGameStatus: body?.kind === "multiplayer" ? "waiting" : null,
        seatsOpen: body?.kind === "multiplayer" ? 1 : null,
      });
      state.challenge = challenge;
      return HttpResponse.json(
        { challenge, path: `/challenge/${challenge.id}` },
        { status: 201 }
      );
    }),

    http.get(`${FN}/get-challenge`, () => {
      track("get-challenge");
      if (!state.challenge) {
        return HttpResponse.json(
          { message: "That challenge link was not found." },
          { status: 404 }
        );
      }
      return HttpResponse.json({ challenge: state.challenge });
    }),

    http.post(`${FN}/accept-challenge`, () => {
      track("accept-challenge");
      if (state.challengeAcceptErrorStatus) {
        return HttpResponse.json(
          {
            message: "Multiplayer challenges need an unlocked account.",
            code: "account_locked",
            unlockUrl: "/unlock?next=%2Fchallenge%2FMockChallenge1",
            state: "unlock_required",
            challenge: state.challenge,
          },
          { status: state.challengeAcceptErrorStatus }
        );
      }
      if (!state.challenge) {
        return HttpResponse.json(
          { message: "That challenge link was not found." },
          { status: 404 }
        );
      }
      if (state.challenge.kind === "multiplayer") {
        state.challenge = { ...state.challenge, status: "accepted", acceptedByYou: true };
        state.gameStatus = "waiting";
        return HttpResponse.json({
          state: "ready_multiplayer",
          challenge: state.challenge,
          gamePublicId: state.challenge.targetGamePublicId || "ChallengeGame1",
          path: `/game/${state.challenge.targetGamePublicId || "ChallengeGame1"}`,
        });
      }
      const battle = JSON.parse(JSON.stringify(state.challenge.snapshot.battle));
      battle.turnCount = 1;
      battle.playerRobot = {
        ...battle.playerRobot, id: "player-mock-user", name: "MockRobot",
        position: { x: 0, y: 0 }, coins: 0,
      };
      battle.enemies = battle.enemies.map((e: any) => ({ ...e, coins: 0 }));
      return HttpResponse.json({
        state: "ready_arcade",
        challenge: state.challenge,
        battle,
        targetScore: state.challenge.snapshot.targetScore,
        challengerName: state.challenge.snapshot.challengerName,
        path: `/arcade?challenge=${state.challenge.id}`,
      });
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
        name: "Practice Game",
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
