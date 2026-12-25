/**
 * WebMCP tools for Robits (https://webmachinelearning.github.io/webmcp/).
 * Registers agent-callable tools via navigator.modelContext when available;
 * a no-op in browsers without WebMCP. Tools act as the signed-in user (or
 * sign in / create an account first) and call the same authenticated
 * functions as the UI, so hidden programmed moves stay hidden server-side.
 * Passwords and tokens are never returned to the agent.
 */
import { registerUser, loginUser, logoutUser, getAuthToken } from "./authService";

const API = "/.netlify/functions";

// Simple client-side rate limiting per tool (server auth still applies).
const buckets = new Map<string, number[]>();
export function rateLimitOk(tool: string, limit = 30, windowMs = 60_000): boolean {
  const now = Date.now();
  const hits = (buckets.get(tool) || []).filter((t) => now - t < windowMs);
  if (hits.length >= limit) return false;
  hits.push(now);
  buckets.set(tool, hits);
  return true;
}

async function call(path: string, init: RequestInit = {}): Promise<any> {
  const token = getAuthToken();
  const res = await fetch(`${API}/${path}`, {
    ...init,
    headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(init.headers || {}) },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.message || `Request failed (${res.status})`);
  return data;
}
const post = (path: string, body: any) => call(path, { method: "POST", body: JSON.stringify(body ?? {}) });

function guard(tool: string, limit = 30) {
  if (!rateLimitOk(tool, limit)) throw new Error(`Rate limit for ${tool}: try again in a minute.`);
}
function requireSignedIn() {
  if (!getAuthToken()) throw new Error("Not signed in. Call robits_sign_in or robits_create_account first.");
}

function withAbsoluteGameUrls<T extends Record<string, any>>(result: T): T {
  const origin = typeof window !== "undefined" ? window.location.origin : "";
  const path = result.gameUrl || result.shareLink ||
    (result.publicId || result.gameId ? `/game/${result.publicId || result.gameId}` : undefined);
  if (!path) return result;
  const absolute = origin && path.startsWith("/") ? `${origin}${path}` : path;
  return { ...result, gameUrl: absolute, shareLink: absolute };
}

/** Constant moves in palette order. Backward/Shoot/Shield/Blast/Mine are cards. */
export const CONSTANT_MOVES = ["TURN_LEFT", "MOVE_FORWARD", "TURN_RIGHT", "STAY", "LASER"] as const;
export const BASE_MOVES = CONSTANT_MOVES;
/** Legacy special ids, accepted only as a create-game translation input. */
export const LEGACY_SPECIAL_MOVES = ["SHOOT", "SHIELD", "BLAST", "MINE", "LASER"] as const;
export const SPECIAL_MOVES = ["LASER"] as const;
export const CARD_MOVES = [
  "CARD_DOUBLE_FORWARD", "CARD_U_TURN", "CARD_SIDESTEP_LEFT",
  "CARD_SIDESTEP_RIGHT", "CARD_MAGNET_PULL", "CARD_WARP_ALPHA",
  "CARD_WARP_BETA", "CARD_WARP_GAMMA", "CARD_BACKWARD", "CARD_SHOOT",
  "CARD_SHIELD", "CARD_BLAST", "CARD_MINE", "CARD_FORWARD_3",
] as const;
export const ALLOWED_TURN_DEADLINE_HOURS = [1, 6, 12, 24, 48, 72, 168] as const;

function validateSpecials(specials: unknown): string[] | undefined {
  if (specials === undefined) return undefined;
  const list = Array.isArray(specials)
    ? specials.map((v) => (typeof v === "string" ? v.trim().toUpperCase() : ""))
    : [];
  if (
    list.length > 5 ||
    new Set(list).size !== list.length ||
    list.some((v) => !(LEGACY_SPECIAL_MOVES as readonly string[]).includes(v))
  ) {
    throw new Error(`specials (legacy) must be 0-5 distinct values from ${LEGACY_SPECIAL_MOVES.join(", ")}; Laser is constant and Shoot/Shield/Blast/Mine are cards.`);
  }
  return list;
}

function validateCreateGameArgs(a: any) {
  if (a?.maxPlayers !== undefined &&
      (!Number.isInteger(a.maxPlayers) || a.maxPlayers < 2 || a.maxPlayers > 10)) {
    throw new Error("maxPlayers must be an integer between 2 and 10.");
  }
  if (a?.coinsToWin !== undefined &&
      (!Number.isInteger(a.coinsToWin) || a.coinsToWin < 1 || a.coinsToWin > 18)) {
    throw new Error("coinsToWin must be an integer between 1 and 18.");
  }
  if (a?.cardHandSize !== undefined &&
      (![0, 3, 6].includes(a.cardHandSize))) {
    throw new Error("cardHandSize must be 0, 3, or 6.");
  }
  if (a?.gridSize !== undefined &&
      (!Number.isInteger(a.gridSize) || a.gridSize < 4 || a.gridSize > 24)) {
    throw new Error("gridSize must be an integer between 4 and 24.");
  }
  if (a?.turnDeadlineHours !== undefined &&
      !(ALLOWED_TURN_DEADLINE_HOURS as readonly number[]).includes(a.turnDeadlineHours)) {
    throw new Error(`turnDeadlineHours must be one of ${ALLOWED_TURN_DEADLINE_HOURS.join(", ")}.`);
  }
  if (a?.enabledCards !== undefined) {
    const cards = ["CARD_DOUBLE_FORWARD", "CARD_U_TURN", "CARD_SIDESTEP_LEFT", "CARD_SIDESTEP_RIGHT", "CARD_MAGNET_PULL", "CARD_WARP_ALPHA", "CARD_WARP_BETA", "CARD_WARP_GAMMA", "CARD_BACKWARD", "CARD_SHOOT", "CARD_SHIELD", "CARD_BLAST", "CARD_MINE", "CARD_FORWARD_3"];
    if (!Array.isArray(a.enabledCards) || a.enabledCards.length > 14 ||
        new Set(a.enabledCards).size !== a.enabledCards.length ||
        a.enabledCards.some((v: unknown) => typeof v !== "string" || !cards.includes(v))) {
      throw new Error(`enabledCards must be 0-14 distinct values from ${cards.join(", ")}.`);
    }
  }
  return validateSpecials(a?.specials ?? a?.specialMoves);
}

function validateSubmitMovesArgs(a: any): { type: string; cardId?: string }[] {
  if (!Number.isInteger(a?.gameId) || a.gameId < 1) {
    throw new Error("gameId must be a positive integer.");
  }
  if (!Number.isInteger(a?.turnNumber) || a.turnNumber < 1) {
    throw new Error("turnNumber must be a positive integer.");
  }
  if (!Array.isArray(a?.moves) || a.moves.length < 1 || a.moves.length > 7) {
    throw new Error("moves must be 1 to 7 commands total; cards take a register slot, e.g. [\"MOVE_FORWARD\", \"STAY\"] or [{type:\"CARD_U_TURN\", cardId:\"<id from your queue>\"}].");
  }
  const allowed = [...CONSTANT_MOVES, ...CARD_MOVES] as readonly string[];
  const moves = a.moves.map((m: unknown) => {
    if (typeof m === "string") return { type: m.trim().toUpperCase() };
    if (m && typeof m === "object") {
      const type = typeof (m as any).type === "string" ? (m as any).type.trim().toUpperCase() : "";
      const cardId = typeof (m as any).cardId === "string" ? (m as any).cardId : undefined;
      return cardId ? { type, cardId } : { type };
    }
    return { type: "" };
  });
  const bad = moves.find((m) => !allowed.includes(m.type));
  if (bad) {
    throw new Error(`moves entries must be command types (${allowed.join(", ")}); got ${JSON.stringify(bad.type || a.moves[moves.indexOf(bad)])}.`);
  }
  const cardMoves = moves.filter((m) => (CARD_MOVES as readonly string[]).includes(m.type));
  if (moves.length > 7) throw new Error("At most 7 commands total; cards take a register slot.");
  if (cardMoves.some((m) => !m.cardId)) {
    throw new Error("A card move needs cardId: the id of that card in your card hand (see gameState.playerRobot.cardHand from robits_get_game_state).");
  }
  if (a?.cardTrashId !== undefined && a.cardTrashId !== null &&
      (typeof a.cardTrashId !== "string" || !a.cardTrashId)) {
    throw new Error("cardTrashId must be the id of a card in your card hand, or omitted.");
  }
  if (a?.cardTrashId && cardMoves.some((m) => m.cardId === a.cardTrashId)) {
    throw new Error("A card cannot be both played and trashed in the same turn.");
  }
  return moves;
}

function validateSearchQuery(a: any): string {
  const query = typeof a?.query === "string" ? a.query.trim() : "";
  if (query.length < 2) {
    throw new Error("query must be a callsign prefix of at least 2 characters.");
  }
  return query;
}

export const WEBMCP_TOOLS = [
  {
    name: "robits_create_account",
    description: "Create a Robits account and sign in. Returns the user profile (never the password or token).",
    inputSchema: { type: "object", properties: { username: { type: "string" }, email: { type: "string" }, password: { type: "string", minLength: 8 } }, required: ["username", "email", "password"] },
    execute: async (a: any) => { guard("robits_create_account", 5); const r = await registerUser(a); return { user: r.user, verificationRequired: !!r.verificationRequired }; },
  },
  {
    name: "robits_sign_in",
    description: "Sign in to Robits with email and password. Returns the user profile only.",
    inputSchema: { type: "object", properties: { email: { type: "string" }, password: { type: "string" } }, required: ["email", "password"] },
    execute: async (a: any) => { guard("robits_sign_in", 10); const r = await loginUser(a); return { user: r.user }; },
  },
  {
    name: "robits_sign_out",
    description: "Sign out of Robits.",
    inputSchema: { type: "object", properties: {} },
    execute: async () => { guard("robits_sign_out", 10); await logoutUser(); return { signedOut: true }; },
  },
  {
    name: "robits_list_games",
    description: "List lobby games (open, waiting, and your active games).",
    inputSchema: { type: "object", properties: {} },
    execute: async () => { guard("robits_list_games"); requireSignedIn(); return call("list-games"); },
  },
  {
    name: "robits_create_game",
    description: "Create a multiplayer game. Optional settings: maxPlayers (2-10, default 2 in the tester prefill), coinsToWin (1-18, default 10), gridSize (4-24, default 12), turnDeadlineHours (1, 6, 12, 24, 48, 72, or 168; default 24), cardHandSize (0, 3, or 6, default 3; 0 turns card hands off), enabledCards (choose any 0-14 card types to allow, including CARD_BACKWARD, CARD_SHOOT, CARD_SHIELD, CARD_BLAST, CARD_MINE; default all 14). Constant moves are always TURN_LEFT, MOVE_FORWARD, TURN_RIGHT, STAY, LASER. Legacy specials input is still accepted and translated to card toggles when enabledCards is omitted. Returns the new game with the applied settings echoed plus gameUrl/shareLink to share.",
    inputSchema: { type: "object", properties: { maxPlayers: { type: "integer", minimum: 2, maximum: 10, default: 2 }, coinsToWin: { type: "integer", minimum: 1, maximum: 18, default: 10 }, gridSize: { type: "integer", minimum: 4, maximum: 24, default: 12 }, turnDeadlineHours: { type: "integer", enum: [1, 6, 12, 24, 48, 72, 168], default: 24 }, specials: { type: "array", description: "Legacy only: translated to enabledCards when enabledCards is omitted. Laser is constant.", items: { type: "string", enum: ["SHOOT", "SHIELD", "BLAST", "MINE", "LASER"] }, minItems: 0, maxItems: 5, uniqueItems: true }, cardHandSize: { type: "integer", enum: [0, 3, 6], default: 3 }, enabledCards: { type: "array", items: { type: "string", enum: ["CARD_DOUBLE_FORWARD", "CARD_U_TURN", "CARD_SIDESTEP_LEFT", "CARD_SIDESTEP_RIGHT", "CARD_MAGNET_PULL", "CARD_WARP_ALPHA", "CARD_WARP_BETA", "CARD_WARP_GAMMA", "CARD_BACKWARD", "CARD_SHOOT", "CARD_SHIELD", "CARD_BLAST", "CARD_MINE", "CARD_FORWARD_3"] }, minItems: 0, maxItems: 14, uniqueItems: true, default: ["CARD_DOUBLE_FORWARD", "CARD_U_TURN", "CARD_SIDESTEP_LEFT", "CARD_SIDESTEP_RIGHT", "CARD_MAGNET_PULL", "CARD_WARP_ALPHA", "CARD_WARP_BETA", "CARD_WARP_GAMMA", "CARD_BACKWARD", "CARD_SHOOT", "CARD_SHIELD", "CARD_BLAST", "CARD_MINE", "CARD_FORWARD_3"] } } },
    execute: async (a: any) => { const specials = validateCreateGameArgs(a ?? {}); guard("robits_create_game", 10); requireSignedIn(); const appliedSettings = { maxPlayers: a?.maxPlayers ?? 2, coinsToWin: a?.coinsToWin ?? 10, gridSize: a?.gridSize ?? 12, turnDeadlineHours: a?.turnDeadlineHours ?? 24, specials: ["LASER"], ...(specials !== undefined ? { legacySpecials: specials } : {}), cardHandSize: a?.cardHandSize ?? 3, enabledCards: a?.enabledCards ?? (specials !== undefined ? undefined : ["CARD_DOUBLE_FORWARD", "CARD_U_TURN", "CARD_SIDESTEP_LEFT", "CARD_SIDESTEP_RIGHT", "CARD_MAGNET_PULL", "CARD_WARP_ALPHA", "CARD_WARP_BETA", "CARD_WARP_GAMMA", "CARD_BACKWARD", "CARD_SHOOT", "CARD_SHIELD", "CARD_BLAST", "CARD_MINE", "CARD_FORWARD_3"]) }; const { legacySpecials: _legacy, ...bodySettings } = appliedSettings as any; const result = await post("create-game", { ...bodySettings, ...(specials !== undefined ? { specials } : {}), specialMoves: specials ?? ["LASER"] }); return withAbsoluteGameUrls({ ...result, settings: result.settings ?? appliedSettings, appliedSettings: result.appliedSettings ?? result.settings ?? appliedSettings }); },
  },
  {
    name: "robits_join_game",
    description: "Join a waiting game by numeric gameId or public invite id.",
    inputSchema: { type: "object", properties: { gameId: { type: ["integer", "string"] } }, required: ["gameId"] },
    execute: async (a: any) => { guard("robits_join_game", 20); requireSignedIn(); return post("join-game", a); },
  },
  {
    name: "robits_start_game",
    description: "Start a waiting game you host (needs at least 2 players).",
    inputSchema: { type: "object", properties: { gameId: { type: "integer" } }, required: ["gameId"] },
    execute: async (a: any) => { guard("robits_start_game", 10); requireSignedIn(); return post("start-game", a); },
  },
  {
    name: "robits_get_game_state",
    description: "Get state for a game: board, players, coins, turn, lock status, cardHandSize, and YOUR private hand (gameState.playerRobot.cardHand). Other players' programmed moves and card types are never included; you see only their cardCount.",
    inputSchema: { type: "object", properties: { gameId: { type: ["integer", "string"] } }, required: ["gameId"] },
    execute: async (a: any) => { guard("robits_get_game_state", 60); requireSignedIn(); return call(`get-game-state/${encodeURIComponent(String(a.gameId))}`); },
  },
  {
    name: "robits_submit_moves",
    description: "Lock in your program for a turn. moves is an ordered array of constant command types TURN_LEFT, MOVE_FORWARD, TURN_RIGHT, STAY, LASER, or card objects. Backward, Shoot, Shield, Blast, and Mine are cards: use {type: CARD_BACKWARD|CARD_SHOOT|CARD_SHIELD|CARD_BLAST|CARD_MINE|CARD_DOUBLE_FORWARD|CARD_U_TURN|CARD_SIDESTEP_LEFT|CARD_SIDESTEP_RIGHT|CARD_FORWARD_3|CARD_MAGNET_PULL|CARD_WARP_ALPHA|CARD_WARP_BETA|CARD_WARP_GAMMA, cardId} with the card id from get_game_state; each takes one of your 7 register slots; any number may be played as long as they fit. You may also trash one other card: pass cardTrashId (its type stays private). Programs are secret until every player locks in and the turn executes interleaved, one command per player in rotation.",
    inputSchema: { type: "object", properties: { gameId: { type: "integer", minimum: 1 }, turnNumber: { type: "integer", minimum: 1 }, moves: { type: "array", items: { anyOf: [{ type: "string", enum: ["TURN_LEFT", "MOVE_FORWARD", "TURN_RIGHT", "STAY", "LASER"] }, { type: "object", properties: { type: { type: "string", enum: ["CARD_DOUBLE_FORWARD", "CARD_U_TURN", "CARD_SIDESTEP_LEFT", "CARD_SIDESTEP_RIGHT", "CARD_MAGNET_PULL", "CARD_WARP_ALPHA", "CARD_WARP_BETA", "CARD_WARP_GAMMA", "CARD_BACKWARD", "CARD_SHOOT", "CARD_SHIELD", "CARD_BLAST", "CARD_MINE", "CARD_FORWARD_3"] }, cardId: { type: "string" } }, required: ["type", "cardId"] }] }, minItems: 1, maxItems: 7 }, cardTrashId: { type: "string" } }, required: ["gameId", "turnNumber", "moves"] },
    execute: async (a: any) => { const moves = validateSubmitMovesArgs(a ?? {}); guard("robits_submit_moves", 20); requireSignedIn(); return post("submit-moves", { gameId: a.gameId, turnNumber: a.turnNumber, moves: moves.map((m, i: number) => ({ id: `mcp-${i}`, type: m.type, ...(m.cardId ? { cardId: m.cardId } : {}) })), cardTrashId: a.cardTrashId || null }); },
  },
  {
    name: "robits_add_friend",
    description: "Add a friend by callsign (username).",
    inputSchema: { type: "object", properties: { username: { type: "string" } }, required: ["username"] },
    execute: async (a: any) => { guard("robits_add_friend", 20); requireSignedIn(); return post("friends", a); },
  },
  {
    name: "robits_list_friends",
    description: "List friends and recent opponents.",
    inputSchema: { type: "object", properties: {} },
    execute: async () => { guard("robits_list_friends"); requireSignedIn(); return call("friends"); },
  },
  {
    name: "robits_search_users",
    description: "Search operators by callsign prefix.",
    inputSchema: { type: "object", properties: { query: { type: "string", minLength: 2 } }, required: ["query"] },
    execute: async (a: any) => { const query = validateSearchQuery(a ?? {}); guard("robits_search_users", 30); requireSignedIn(); return call(`search-users?q=${encodeURIComponent(query)}`); },
  },
  {
    name: "robits_invite_player",
    description: "Invite a user (by userId from search/friends) to a waiting game. Returns the recipient, game, and invite status.",
    inputSchema: { type: "object", properties: { gameId: { type: "integer", minimum: 1 }, targetUserId: { type: "string" } }, required: ["gameId", "targetUserId"] },
    execute: async (a: any) => { guard("robits_invite_player", 20); requireSignedIn(); const result = await post("invite-player", a); return withAbsoluteGameUrls({ ...result, gameId: result.gameId ?? a.gameId, targetUserId: result.targetUserId ?? a.targetUserId, recipient: result.recipient ?? result.invitedUser ?? { userId: a.targetUserId }, inviteStatus: result.inviteStatus ?? "sent" }); },
  },
  {
    name: "robits_notifications",
    description: "List your in-app notifications (invites, turn ready, reminders).",
    inputSchema: { type: "object", properties: {} },
    execute: async () => { guard("robits_notifications", 30); requireSignedIn(); return call("get-notifications"); },
  },
  {
    name: "robits_create_rematch",
    description: "Create a play-again lobby from a completed game; other players opt in.",
    inputSchema: { type: "object", properties: { gameId: { type: "integer" } }, required: ["gameId"] },
    execute: async (a: any) => { guard("robits_create_rematch", 10); requireSignedIn(); return post("create-rematch", a); },
  },
];

let registered = false;
export function registerWebMCP(): void {
  if (registered || typeof navigator === "undefined") return;
  registered = true;
  // Page bridge for the Robits Chrome extension (extension/ in repo):
  // same tools, same execute path, existing session. No passwords
  // are handled by the extension; sign in through the web app.
  try {
    (window as any).__robitsWebMCP = {
      version: 1,
      tools: WEBMCP_TOOLS.map((t) => ({
        name: t.name, description: t.description, inputSchema: t.inputSchema,
      })),
      invoke: async (name: string, args: unknown) => {
        const tool = WEBMCP_TOOLS.find((t) => t.name === name);
        if (!tool) throw new Error(`Unknown tool: ${name}`);
        if (name === "robits_create_account" || name === "robits_sign_in") {
          throw new Error("Sign in through the Robits web app; the extension never handles passwords.");
        }
        return tool.execute(args ?? {});
      },
    };
  } catch { /* bridge is best-effort */ }
  const mc: any = (navigator as any).modelContext;
  if (!mc) return;
  try {
    if (typeof mc.provideContext === "function") mc.provideContext({ tools: WEBMCP_TOOLS });
    else if (typeof mc.registerTool === "function") WEBMCP_TOOLS.forEach((t) => mc.registerTool(t));
  } catch { /* WebMCP unavailable or rejected; site works normally */ }
}
