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
    execute: async () => { await logoutUser(); return { signedOut: true }; },
  },
  {
    name: "robits_list_games",
    description: "List lobby games (open, waiting, and your active games).",
    inputSchema: { type: "object", properties: {} },
    execute: async () => { guard("robits_list_games"); requireSignedIn(); return call("list-games"); },
  },
  {
    name: "robits_create_game",
    description: "Create a multiplayer game. Optional settings mirror the create-game form (name, maxPlayers, gridSize, coinsToWin, turnDeadlineHours, specials: choose any count 0-5 of SHOOT, LASER, SHIELD, BLAST, MINE when supported). Returns the new game; share its invite link from the waiting room.",
    inputSchema: { type: "object", properties: { name: { type: "string" }, maxPlayers: { type: "integer", minimum: 2, maximum: 12 }, coinsToWin: { type: "integer", minimum: 1 }, turnDeadlineHours: { type: "number" }, specials: { type: "array", items: { type: "string" } } } },
    execute: async (a: any) => { guard("robits_create_game", 10); requireSignedIn(); const q = new URLSearchParams(); if (a.maxPlayers) q.set("maxPlayers", String(a.maxPlayers)); if (a.turnDeadlineHours) q.set("turnDeadlineHours", String(a.turnDeadlineHours)); return post(`create-game?${q}`, { coinsToWin: a.coinsToWin, specials: a.specials }); },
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
    description: "Get public state for a game: board, players, coins, turn, lock status. Other players' programmed moves are never included before execution.",
    inputSchema: { type: "object", properties: { gameId: { type: ["integer", "string"] } }, required: ["gameId"] },
    execute: async (a: any) => { guard("robits_get_game_state", 60); requireSignedIn(); return call(`get-game-state/${encodeURIComponent(String(a.gameId))}`); },
  },
  {
    name: "robits_submit_moves",
    description: "Lock in your program for a turn. moves is an ordered array of command types: MOVE_FORWARD, TURN_LEFT, TURN_RIGHT, STAY, plus the game's chosen specials (SHOOT, LASER, SHIELD, BLAST, MINE) when enabled. Programs are secret until every player locks in and the turn executes interleaved, one command per player in rotation.",
    inputSchema: { type: "object", properties: { gameId: { type: "integer" }, turnNumber: { type: "integer" }, moves: { type: "array", items: { type: "string" }, minItems: 1, maxItems: 12 } }, required: ["gameId", "turnNumber", "moves"] },
    execute: async (a: any) => { guard("robits_submit_moves", 20); requireSignedIn(); return post("submit-moves", { gameId: a.gameId, turnNumber: a.turnNumber, moves: a.moves.map((type: string, i: number) => ({ id: `mcp-${i}`, type })) }); },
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
    inputSchema: { type: "object", properties: { query: { type: "string" } }, required: ["query"] },
    execute: async (a: any) => { guard("robits_search_users", 30); requireSignedIn(); return call(`search-users?q=${encodeURIComponent(a.query)}`); },
  },
  {
    name: "robits_invite_player",
    description: "Invite a user (by userId from search/friends) to a waiting game.",
    inputSchema: { type: "object", properties: { gameId: { type: "integer" }, targetUserId: { type: "string" } }, required: ["gameId", "targetUserId"] },
    execute: async (a: any) => { guard("robits_invite_player", 20); requireSignedIn(); return post("invite-player", a); },
  },
  {
    name: "robits_notifications",
    description: "List your in-app notifications (invites, turn ready, reminders).",
    inputSchema: { type: "object", properties: {} },
    execute: async () => { guard("robits_notifications", 30); requireSignedIn(); return call("get-notifications"); },
  },
  {
    name: "robits_create_rematch",
    description: "Create a rematch lobby from a completed game; other players opt in.",
    inputSchema: { type: "object", properties: { gameId: { type: "integer" } }, required: ["gameId"] },
    execute: async (a: any) => { guard("robits_create_rematch", 10); requireSignedIn(); return post("create-rematch", a); },
  },
];

let registered = false;
export function registerWebMCP(): void {
  if (registered || typeof navigator === "undefined") return;
  const mc: any = (navigator as any).modelContext;
  if (!mc) return;
  registered = true;
  try {
    if (typeof mc.provideContext === "function") mc.provideContext({ tools: WEBMCP_TOOLS });
    else if (typeof mc.registerTool === "function") WEBMCP_TOOLS.forEach((t) => mc.registerTool(t));
  } catch { /* WebMCP unavailable or rejected; site works normally */ }
}
