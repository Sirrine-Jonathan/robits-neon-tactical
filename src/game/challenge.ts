import { BattleState, BotPersonality, Hazard, Position, RobotState, Team } from "../types";
import { getArenaStartPositions, getBotStartPositions, getFacingTowardCenter } from "./boardGenerator";
import { normalizeSpecialMoves, specialMoveLabel } from "./specials";
import { dealHand, normalizeCardHandSize, normalizeEnabledCards, publicRobot } from "./cards";

/**
 * Challenge links: a finished game becomes a shareable challenge.
 *
 * Two kinds, kept separate so a public link can never leak paid
 * multiplayer access:
 * - "arcade": clone the finished arcade setup (board, hazards,
 *   specials, bot personalities); the challenger's score is the
 *   target to beat. Playable by any signed-in account.
 * - "multiplayer": a real waiting game with the challenger seated
 *   and labeled bots filling every seat except the recipient's.
 *   Accepting checks account entitlement server-side.
 *
 * This module is pure (no DOM, no fetch) so the server functions,
 * the landing page, and unit tests all derive recipient state,
 * snapshots, and share text from the same code.
 */

export type ChallengeKind = "arcade" | "multiplayer";

/** Where a challenge link was created/shared; analytics source tag. */
export const CHALLENGE_SOURCES = [
  "results",
  "profile",
  "bot_seed",
  "instagram",
  "itch",
  "agent",
  "reshare",
  "direct",
] as const;
export type ChallengeSource = (typeof CHALLENGE_SOURCES)[number];

export function normalizeChallengeSource(input: unknown): ChallengeSource {
  return (CHALLENGE_SOURCES as readonly string[]).includes(String(input))
    ? (input as ChallengeSource)
    : "direct";
}

/** Challenge links live this long from creation. */
export const CHALLENGE_TTL_DAYS = 14;

export interface ChallengeStanding {
  name: string;
  coins: number;
  isBot: boolean;
  isChallenger: boolean;
}

/** Everything the landing page / share card needs about the source match. */
export interface ChallengeSnapshot {
  /** Final board, renderable by the real BoardGrid. */
  battle: BattleState;
  standings: ChallengeStanding[];
  winnerName: string;
  /** Score the recipient has to beat (arcade) / challenger's score. */
  targetScore: number;
  challengerName: string;
  challengerIsBot: boolean;
  turns: number;
  setupLine: string;
}

export interface ChallengeRecordView {
  id: string;
  kind: ChallengeKind;
  source: ChallengeSource;
  status: "open" | "accepted" | "expired";
  expiresAt: string;
  createdAt: string;
  snapshot: ChallengeSnapshot;
  /** Multiplayer only: public id of the waiting game. */
  targetGamePublicId?: string | null;
  targetGameStatus?: string | null;
  seatsOpen?: number | null;
  acceptedByYou?: boolean;
  isYours?: boolean;
}

export type ChallengeRecipientState =
  | "not_found"
  | "expired"
  | "started"
  | "full"
  | "accepted_by_you"
  | "own_challenge"
  | "login_required"
  | "unlock_required"
  | "ready_arcade"
  | "ready_multiplayer";

export interface ChallengeViewer {
  authenticated: boolean;
  /** Signed in but multiplayer-locked (arcade-only account). */
  locked: boolean;
}

/**
 * The one recipient-state derivation, shared by the landing page
 * and the accept endpoint so the button a recipient sees always
 * matches what the server will do.
 */
export function challengeRecipientState(
  challenge: ChallengeRecordView | null | undefined,
  viewer: ChallengeViewer,
  now: Date = new Date()
): ChallengeRecipientState {
  if (!challenge) return "not_found";
  if (challenge.acceptedByYou) return "accepted_by_you";
  if (challenge.isYours) return "own_challenge";
  const expired =
    challenge.status === "expired" ||
    new Date(challenge.expiresAt).getTime() <= now.getTime();
  // A multiplayer match that already started is reported as started
  // even if the link also expired: that is the clearer result.
  if (
    challenge.kind === "multiplayer" &&
    challenge.targetGameStatus &&
    challenge.targetGameStatus !== "waiting"
  ) {
    return challenge.targetGameStatus === "completed" ||
      challenge.targetGameStatus === "cancelled" ||
      challenge.targetGameStatus === "abandoned"
      ? "expired"
      : "started";
  }
  if (expired) return "expired";
  if (challenge.status === "accepted") {
    // Someone else took the seat. Arcade challenges stay open for
    // every recipient, so only multiplayer reaches this branch.
    return challenge.kind === "multiplayer" ? "full" : "ready_arcade";
  }
  if (
    challenge.kind === "multiplayer" &&
    challenge.seatsOpen !== null &&
    challenge.seatsOpen !== undefined &&
    challenge.seatsOpen <= 0
  ) {
    return "full";
  }
  if (!viewer.authenticated) return "login_required";
  if (challenge.kind === "multiplayer" && viewer.locked) return "unlock_required";
  return challenge.kind === "arcade" ? "ready_arcade" : "ready_multiplayer";
}

const HAZARD_TYPES = new Set([
  "CONVEYOR", "INSTANT_ROTATOR_CW", "INSTANT_ROTATOR_CCW", "INSTANT_ROTATOR",
  "WARP", "SLICK", "MAGNET", "COIN_SPAWNER", "SHOCK",
]);
const PERSONALITIES = new Set(["hunter", "defender", "balanced"]);

function cleanPos(value: any, gridSize: number): Position | null {
  const x = Math.floor(Number(value?.x));
  const y = Math.floor(Number(value?.y));
  if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
  if (x < 0 || y < 0 || x >= gridSize || y >= gridSize) return null;
  return { x, y };
}

function cleanName(value: unknown, fallback: string): string {
  const name = String(value ?? "").replace(/\s+/g, " ").trim().slice(0, 40);
  return name || fallback;
}

function cleanRobot(value: any, gridSize: number, fallbackName: string): RobotState | null {
  const position = cleanPos(value?.position, gridSize);
  if (!position) return null;
  const facing = [0, 1, 2, 3].includes(Number(value?.facing)) ? Number(value.facing) : 0;
  return {
    id: cleanName(value?.id, fallbackName).replace(/[^A-Za-z0-9_-]/g, "-"),
    name: cleanName(value?.name, fallbackName),
    team: Team.ENEMY,
    position,
    facing: facing as RobotState["facing"],
    maxHp: 100,
    currentHp: Math.max(0, Math.min(100, Math.floor(Number(value?.currentHp)) || 100)),
    coins: Math.max(0, Math.min(999, Math.floor(Number(value?.coins)) || 0)),
    color: /^[a-z]+$/i.test(String(value?.color ?? "")) ? String(value.color) : "cyan",
    skipCommandFlag: false,
    isBot: value?.isBot === true || String(value?.id ?? "").startsWith("bot-"),
    botPersonality: PERSONALITIES.has(value?.botPersonality)
      ? (value.botPersonality as BotPersonality)
      : undefined,
    robotShape: typeof value?.robotShape === "string" ? value.robotShape.slice(0, 24) : undefined,
    patternPreset: typeof value?.patternPreset === "string" ? value.patternPreset.slice(0, 40) : undefined,
    patternBg: typeof value?.patternBg === "string" ? value.patternBg.slice(0, 16) : undefined,
    patternFg: typeof value?.patternFg === "string" ? value.patternFg.slice(0, 16) : undefined,
    patternScale: Number.isFinite(Number(value?.patternScale)) ? Number(value.patternScale) : undefined,
  };
}

/**
 * Validate and sanitize a finished arcade battle sent by the client.
 * Arcade runs locally, so the snapshot is client-reported: every
 * field is clamped to the game's real ranges, identity fields
 * (user ids, avatar URLs) are stripped, and the game must actually
 * be finished. The score only sets a target to beat; it grants
 * nothing, so a forged snapshot cannot unlock anything.
 */
export function sanitizeFinishedBattle(
  input: any
): { battle: BattleState } | { error: string } {
  if (!input || typeof input !== "object") return { error: "A finished game is required." };
  const gridSize = Math.floor(Number(input.gridSize));
  if (!Number.isFinite(gridSize) || gridSize < 4 || gridSize > 20) {
    return { error: "That board size is not supported." };
  }
  const coinsToWin = Math.floor(Number(input.coinsToWin));
  if (!Number.isFinite(coinsToWin) || coinsToWin < 1 || coinsToWin > 18) {
    return { error: "That coin target is not supported." };
  }
  const player = cleanRobot(input.playerRobot, gridSize, "Operator");
  if (!player) return { error: "The finished game is missing its player robit." };
  player.team = Team.PLAYER;
  player.isBot = false;
  const enemiesRaw = Array.isArray(input.enemies) ? input.enemies.slice(0, 9) : [];
  const enemies = enemiesRaw
    .map((e: any, i: number) => cleanRobot(e, gridSize, `Bot ${i + 1}`))
    .filter(Boolean) as RobotState[];
  if (enemies.length === 0) return { error: "The finished game has no opponents." };
  // Arcade opponents are bots; label them as such everywhere.
  for (const enemy of enemies) enemy.isBot = true;

  const robots = [player, ...enemies];
  if (!robots.some((r) => r.coins >= coinsToWin)) {
    return { error: "Challenge links are created from a finished game." };
  }

  const posList = (value: any, cap: number): Position[] =>
    (Array.isArray(value) ? value : [])
      .slice(0, cap)
      .map((p: any) => cleanPos(p, gridSize))
      .filter(Boolean) as Position[];

  const hazards: Hazard[] = (Array.isArray(input.hazards) ? input.hazards : [])
    .slice(0, gridSize * gridSize)
    .flatMap((h: any) => {
      const pos = cleanPos(h?.pos, gridSize);
      if (!pos || !HAZARD_TYPES.has(String(h?.type))) return [];
      const hazard: Hazard = { type: h.type, pos };
      if ([0, 1, 2, 3].includes(Number(h.dir))) hazard.dir = Number(h.dir) as Hazard["dir"];
      const targetPos = cleanPos(h.targetPos, gridSize);
      if (targetPos) hazard.targetPos = targetPos;
      if (Number.isFinite(Number(h.interval))) hazard.interval = Math.max(1, Math.min(20, Math.floor(Number(h.interval))));
      return [hazard];
    });

  return {
    battle: {
      gridSize,
      coinsToWin,
      turn: Team.PLAYER,
      phase: "PROGRAMMING",
      isThinking: false,
      playerRobot: player,
      enemies,
      walls: posList(input.walls, gridSize * gridSize),
      coins: posList(input.coins, gridSize * gridSize),
      hazards,
      turnCount: Math.max(1, Math.min(10000, Math.floor(Number(input.turnCount)) || 1)),
      turnSequencing: "INTERLEAVED",
      specialMoves: normalizeSpecialMoves(input.specialMoves),
      // Hand size is public setup; the hands themselves are
      // private and are never carried in a challenge snapshot.
      cardHandSize: normalizeCardHandSize(input.cardHandSize),
      enabledCards: normalizeEnabledCards(input.enabledCards),
      bullets: [],
      mines: [],
    },
  };
}

export function setupLineFor(battle: BattleState): string {
  const hazards = [...new Set((battle.hazards ?? []).map((h) =>
    h.type === "SHOCK"
      ? "lightning"
      : String(h.type).toLowerCase().replaceAll("_", " ")))];
  const specials = normalizeSpecialMoves(battle.specialMoves).map(specialMoveLabel);
  const parts = [
    `${battle.gridSize}x${battle.gridSize} arena`,
    `first to ${battle.coinsToWin} coins`,
  ];
  if (hazards.length) parts.push(`hazards: ${hazards.join(", ")}`);
  if (specials.length) parts.push(`specials: ${specials.join(", ")}`);
  const handSize = normalizeCardHandSize(battle.cardHandSize);
  parts.push(handSize > 0 ? `card hand: ${handSize}` : "cards off");
  return parts.join(" · ");
}

export function snapshotFromBattle(
  battle: BattleState,
  challenger: { name: string; isBot?: boolean; robotId?: string }
): ChallengeSnapshot {
  const robots = [battle.playerRobot, ...battle.enemies];
  const standings = robots
    .map((r) => ({
      name: r.name,
      coins: r.coins,
      isBot: !!r.isBot,
      isChallenger: challenger.robotId
        ? r.id === challenger.robotId
        : r.id === battle.playerRobot.id,
    }))
    .sort((a, b) => b.coins - a.coins);
  const challengerRobot =
    robots.find((r) => r.id === challenger.robotId) ?? battle.playerRobot;
  return {
    // Snapshot is public: strip card hands (counts only) and
    // never carry hidden mines or in-flight bullets.
    battle: {
      ...battle,
      mines: [],
      bullets: [],
      cardHandSize: normalizeCardHandSize(battle.cardHandSize),
      enabledCards: normalizeEnabledCards(battle.enabledCards),
      playerRobot: publicRobot(battle.playerRobot),
      enemies: battle.enemies.map((e) => publicRobot(e)),
    },
    standings,
    winnerName: standings[0]?.name ?? challenger.name,
    targetScore: challengerRobot.coins,
    challengerName: challenger.name,
    challengerIsBot: !!challenger.isBot,
    turns: battle.turnCount,
    setupLine: setupLineFor(battle),
  };
}

/**
 * Clone a finished arcade setup for the recipient: same board,
 * hazards, specials, and bot personalities; scores and health
 * reset; robits back at the arena start positions. The stored
 * snapshot carries the end-of-match coin layout, so coins are
 * topped up deterministically when too few remain to reach the
 * coin target.
 */
export function cloneArcadeBattle(
  snapshot: ChallengeSnapshot,
  player: { id: string; name: string }
): BattleState {
  const source = snapshot.battle;
  const gridSize = source.gridSize;
  const playerStart = getArenaStartPositions(gridSize)[0];
  const botStarts = getBotStartPositions(gridSize);
  const enemies = source.enemies.map((enemy, i) => {
    const position = botStarts[i % botStarts.length];
    return {
      ...enemy,
      team: Team.ENEMY,
      position,
      facing: getFacingTowardCenter(position, gridSize),
      coins: 0,
      currentHp: 100,
      maxHp: 100,
      skipCommandFlag: false,
      shieldActive: false,
      drainedSlots: 0,
      pendingMoveDrain: 0,
      isBot: true,
      cardHand: dealHand(normalizeCardHandSize(source.cardHandSize), Math.random, source.enabledCards),
    } as RobotState;
  });
  const playerRobot: RobotState = {
    ...source.playerRobot,
    id: player.id,
    name: player.name,
    team: Team.PLAYER,
    position: playerStart,
    facing: getFacingTowardCenter(playerStart, gridSize),
    coins: 0,
    currentHp: 100,
    maxHp: 100,
    skipCommandFlag: false,
    shieldActive: false,
    drainedSlots: 0,
    pendingMoveDrain: 0,
    isBot: false,
    cardHand: dealHand(normalizeCardHandSize(source.cardHandSize), Math.random, source.enabledCards),
  };

  const blocked = new Set<string>();
  const key = (p: Position) => `${p.x},${p.y}`;
  for (const w of source.walls) blocked.add(key(w));
  for (const h of source.hazards) blocked.add(key(h.pos));
  blocked.add(key(playerStart));
  for (const e of enemies) blocked.add(key(e.position));

  const coins: Position[] = [];
  const coinKeys = new Set<string>();
  for (const coin of source.coins) {
    if (blocked.has(key(coin)) || coinKeys.has(key(coin))) continue;
    coins.push(coin);
    coinKeys.add(key(coin));
  }
  // Deterministic top-up (same challenge, same board) so the clone
  // is always winnable even when the source match ended coin-poor.
  let seed = 2166136261;
  for (const ch of `${snapshot.challengerName}:${snapshot.targetScore}:${gridSize}`) {
    seed ^= ch.charCodeAt(0);
    seed = Math.imul(seed, 16777619);
  }
  const rand = () => {
    seed = Math.imul(seed ^ (seed >>> 15), 2246822519);
    seed ^= seed >>> 13;
    return (seed >>> 0) / 4294967296;
  };
  let guard = 0;
  while (coins.length < source.coinsToWin && guard++ < gridSize * gridSize * 4) {
    const pos = { x: Math.floor(rand() * gridSize), y: Math.floor(rand() * gridSize) };
    if (blocked.has(key(pos)) || coinKeys.has(key(pos))) continue;
    coins.push(pos);
    coinKeys.add(key(pos));
  }

  return {
    gridSize,
    coinsToWin: source.coinsToWin,
    turn: Team.PLAYER,
    phase: "PROGRAMMING",
    isThinking: false,
    playerRobot,
    enemies,
    walls: source.walls.map((w) => ({ ...w })),
    coins,
    hazards: source.hazards.map((h) => ({ ...h, pos: { ...h.pos } })),
    turnCount: 1,
    turnSequencing: "INTERLEAVED",
    specialMoves: normalizeSpecialMoves(source.specialMoves),
    cardHandSize: normalizeCardHandSize(source.cardHandSize),
    enabledCards: normalizeEnabledCards(source.enabledCards),
    bullets: [],
    mines: [],
  };
}

export function challengeTitle(challenge: Pick<ChallengeRecordView, "kind" | "snapshot">): string {
  const { snapshot } = challenge;
  const bot = snapshot.challengerIsBot ? " (bot)" : "";
  return challenge.kind === "arcade"
    ? `${snapshot.challengerName}${bot} scored ${snapshot.targetScore}. Beat it on Robits.`
    : `${snapshot.challengerName}${bot} challenges you to a Robits game.`;
}

export function challengeDescription(challenge: Pick<ChallengeRecordView, "kind" | "snapshot">): string {
  const { snapshot } = challenge;
  const standings = snapshot.standings
    .map((s) => `${s.name}${s.isBot ? " (bot)" : ""} ${s.coins}`)
    .join(", ");
  return `${snapshot.winnerName} won in ${snapshot.turns} turns (${standings}). ${snapshot.setupLine}.`;
}

/** Screen-reader description of the share card / final board. */
export function challengeAltText(challenge: Pick<ChallengeRecordView, "kind" | "snapshot">): string {
  const { snapshot } = challenge;
  const robots = [snapshot.battle.playerRobot, ...snapshot.battle.enemies]
    .map((r) =>
      `${r.name}${r.isBot ? " (bot)" : ""} at column ${r.position.x + 1}, row ${r.position.y + 1} with ${r.coins} coins`)
    .join("; ");
  return `Final Robits board. ${challengeDescription(challenge)} Robits: ${robots}.`;
}
