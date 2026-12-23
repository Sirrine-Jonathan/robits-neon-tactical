/**
 * Spike: invite a browser AI agent (e.g. Gemini in Chrome, when it
 * supports WebMCP) to play one arcade seat via WebMCP tools.
 *
 * Honest limits, by design:
 * - A page cannot summon/invite Gemini directly. It can only register
 *   tools and ask the user to prompt their browser agent.
 * - Agent identity is not exposed to the page, so a connected seat is
 *   labeled "AI opponent via WebMCP", never "Gemini", unless a future
 *   API verifies identity.
 * - Only public board state is exposed: no programmed moves, no cards,
 *   no emails, no account ids.
 * - If WebMCP is unavailable, or the agent stalls past the timeout,
 *   the regular bot plays that seat and the UI says so.
 */
import type { BattleState, CommandType, RobotState } from "../types";
import { BASE_MOVES, SPECIAL_MOVES } from "./webmcp";

export type ArcadeAiStatus =
  | "idle"
  | "waiting"
  | "connected"
  | "fallback"
  | "takeover";

export interface ModelContextLike {
  registerTool?: (tool: unknown, options?: { signal?: AbortSignal }) => unknown;
  provideContext?: (context: { tools: unknown[] }) => unknown;
}

/** Current WebMCP surface is document.modelContext; older drafts used
 *  navigator.modelContext. Resolve both. */
export function resolveModelContext(
  doc: any = typeof document !== "undefined" ? document : undefined,
  nav: any = typeof navigator !== "undefined" ? navigator : undefined,
): ModelContextLike | null {
  const mc = doc?.modelContext ?? nav?.modelContext;
  if (!mc || (typeof mc.registerTool !== "function" && typeof mc.provideContext !== "function")) {
    return null;
  }
  return mc as ModelContextLike;
}

const FACING = ["NORTH", "EAST", "SOUTH", "WEST"] as const;

function publicRobot(r: RobotState, seat: string) {
  return {
    seat,
    name: r.name,
    position: { x: r.position.x, y: r.position.y },
    facing: FACING[r.facing] ?? "NORTH",
    coins: r.coins,
  };
}

/** Public state only. Deliberately excludes ids, userId, programs,
 *  cards/hands, mines ownership details beyond public positions. */
export function publicArcadeState(battle: BattleState, aiSeatId: string) {
  const ai = battle.enemies.find((e) => e.id === aiSeatId);
  return {
    mode: "arcade",
    turn: battle.turnCount,
    phase: battle.phase,
    gridSize: battle.gridSize,
    coinsToWin: battle.coinsToWin,
    specialMoves: [...(battle.specialMoves ?? [])],
    you: ai ? publicRobot(ai, "ai_opponent") : null,
    player: publicRobot(battle.playerRobot, "player"),
    otherOpponents: battle.enemies
      .filter((e) => e.id !== aiSeatId)
      .map((e) => publicRobot(e, "opponent")),
    walls: battle.walls.map((p) => ({ x: p.x, y: p.y })),
    coins: battle.coins.map((p) => ({ x: p.x, y: p.y })),
    hazards: battle.hazards.map((h) => ({
      type: h.type,
      position: { x: h.pos.x, y: h.pos.y },
      ...(h.dir !== undefined ? { direction: FACING[h.dir] } : {}),
      ...(h.targetPos ? { target: { x: h.targetPos.x, y: h.targetPos.y } } : {}),
    })),
    bullets: (battle.bullets ?? []).map((b) => ({
      position: { x: b.pos.x, y: b.pos.y },
      direction: FACING[b.direction],
    })),
    instructions:
      "Program up to 7 commands for this turn with submit_arcade_program. " +
      "Commands execute interleaved, one per robot in rotation. " +
      "Collect coins; first to coinsToWin wins.",
  };
}

export function validateArcadeProgram(
  moves: unknown,
  battle: BattleState,
): CommandType[] {
  if (!Array.isArray(moves) || moves.length < 1 || moves.length > 7) {
    throw new Error("moves must be an array of 1 to 7 command types.");
  }
  const enabledSpecials = new Set<string>(battle.specialMoves ?? []);
  const allowed = new Set<string>([
    ...BASE_MOVES,
    ...SPECIAL_MOVES.filter((s) => enabledSpecials.has(s)),
  ]);
  const normalized = moves.map((m) =>
    typeof m === "string" ? m.trim().toUpperCase() : "",
  );
  const bad = normalized.find((m) => !allowed.has(m));
  if (bad !== undefined) {
    throw new Error(
      `moves entries must be enabled command types (${[...allowed].join(", ")}); got ${JSON.stringify(bad)}.`,
    );
  }
  return normalized as CommandType[];
}

export interface ArcadeAiInvite {
  status: ArcadeAiStatus;
  /** Register tools; returns false when WebMCP is unavailable. */
  invite: () => boolean;
  cancel: () => void;
  /** Wait for the agent's program for `turn`; null on timeout/fallback. */
  waitForProgram: (turn: number, timeoutMs: number) => Promise<CommandType[] | null>;
  /** Program already submitted for a turn, if any (consumes it). */
  takeProgram: (turn: number) => CommandType[] | null;
}

export function createArcadeAiInvite(opts: {
  getBattle: () => BattleState;
  aiSeatId: string;
  onStatus: (status: ArcadeAiStatus) => void;
  modelContext?: ModelContextLike | null;
}): ArcadeAiInvite {
  let status: ArcadeAiStatus = "idle";
  let abort: AbortController | null = null;
  const submitted = new Map<number, CommandType[]>();
  const waiters = new Map<number, (moves: CommandType[] | null) => void>();

  const setStatus = (next: ArcadeAiStatus) => {
    status = next;
    opts.onStatus(next);
  };

  const tools = [
    {
      name: "get_arcade_state",
      description:
        "Get public state for the arcade game you were invited to: board, " +
        "positions, facing, coins, hazards, turn. Programmed moves and " +
        "private information are never included.",
      inputSchema: { type: "object", properties: {} },
      execute: async () => {
        if (status === "waiting") setStatus("connected");
        return publicArcadeState(opts.getBattle(), opts.aiSeatId);
      },
    },
    {
      name: "submit_arcade_program",
      description:
        "Lock in your program for a turn of the invited arcade game. " +
        "moves is 1-7 command types: MOVE_FORWARD, TURN_LEFT, TURN_RIGHT, " +
        "STAY, plus this game's enabled specials.",
      inputSchema: {
        type: "object",
        properties: {
          turn: { type: "integer", minimum: 1 },
          moves: {
            type: "array",
            items: {
              type: "string",
              enum: [...BASE_MOVES, ...SPECIAL_MOVES],
            },
            minItems: 1,
            maxItems: 7,
          },
        },
        required: ["turn", "moves"],
      },
      execute: async (a: any) => {
        const battle = opts.getBattle();
        const turn = Number.isInteger(a?.turn) ? a.turn : battle.turnCount;
        if (turn !== battle.turnCount) {
          throw new Error(
            `turn must be the current turn (${battle.turnCount}); got ${JSON.stringify(a?.turn)}.`,
          );
        }
        const moves = validateArcadeProgram(a?.moves, battle);
        if (status === "waiting") setStatus("connected");
        submitted.set(turn, moves);
        const waiter = waiters.get(turn);
        if (waiter) {
          waiters.delete(turn);
          waiter(moves);
        }
        return { accepted: true, turn, moves };
      },
    },
  ];

  return {
    get status() {
      return status;
    },
    invite() {
      const mc = opts.modelContext !== undefined ? opts.modelContext : resolveModelContext();
      if (!mc) {
        setStatus("fallback");
        return false;
      }
      abort = new AbortController();
      try {
        if (typeof mc.registerTool === "function") {
          for (const tool of tools) mc.registerTool(tool, { signal: abort.signal });
        } else if (typeof mc.provideContext === "function") {
          mc.provideContext({ tools });
        }
      } catch {
        setStatus("fallback");
        return false;
      }
      setStatus("waiting");
      return true;
    },
    cancel() {
      abort?.abort();
      abort = null;
      submitted.clear();
      for (const waiter of waiters.values()) waiter(null);
      waiters.clear();
      setStatus("idle");
    },
    takeProgram(turn) {
      const moves = submitted.get(turn) ?? null;
      if (moves) submitted.delete(turn);
      return moves;
    },
    waitForProgram(turn, timeoutMs) {
      const existing = submitted.get(turn);
      if (existing) {
        submitted.delete(turn);
        return Promise.resolve(existing);
      }
      if (status !== "waiting" && status !== "connected") {
        return Promise.resolve(null);
      }
      return new Promise((resolve) => {
        const timer = setTimeout(() => {
          waiters.delete(turn);
          setStatus("takeover");
          resolve(null);
        }, timeoutMs);
        waiters.set(turn, (moves) => {
          clearTimeout(timer);
          if (moves) submitted.delete(turn);
          resolve(moves);
        });
      });
    },
  };
}
