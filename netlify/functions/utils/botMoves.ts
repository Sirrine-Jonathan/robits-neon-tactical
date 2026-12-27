import * as schema from "../../../db/schema";
import { eq, and } from "drizzle-orm";
import { getEnemyMove } from "../../../services/geminiService";
import { Team } from "../../../src/types";
import { normalizeSpecialMoves } from "../../../src/game/specials";
import { normalizeCardHandSize, normalizeEnabledCards, resolveEnabledCards, publicRobot } from "../../../src/game/cards";
import { botLockDelayMs, parseSettings } from "./multiplayerBots";

/**
 * Generate and lock bot programs from PUBLIC state only, plus
 * each bot's OWN card hand. The planner never receives
 * any player's programmed moves or anyone else's cards.
 * Existing bot moves for the turn are never overwritten, so a bot
 * program cannot change after a human locks (secret-blind proof).
 * When `respectDelay` is set, bots lock only after their seeded
 * human-like delay; submit-moves passes false as the fallback so a
 * turn never stalls waiting on a bot.
 */
export async function lockBotMoves(
  db: any, game: any, allPlayers: any[], turnNumber: number,
  opts: { respectDelay?: boolean; now?: number } = {},
): Promise<number> {
  const bots = allPlayers.filter(p => p.userId === null);
  if (!bots.length) return 0;
  const settings = parseSettings(game.settings);
  // One malformed robotState must not stall every bot lock.
  const robots = allPlayers.map(p => {
    try { return { ...JSON.parse(p.robotState), id: p.id.toString() }; }
    catch {
      return {
        id: p.id.toString(), name: `Robot ${p.id}`,
        position: { x: 0, y: 0 }, facing: 0, coins: 0,
      };
    }
  });
  const now = opts.now ?? Date.now();
  let locked = 0;
  for (const bot of bots) {
    const existing = await db.select().from(schema.gameMoves).where(and(
      eq(schema.gameMoves.gameId, game.gameId),
      eq(schema.gameMoves.playerId, bot.id),
      eq(schema.gameMoves.turnNumber, turnNumber)));
    if (existing.length) continue;
    if (opts.respectDelay) {
      const turnStart = new Date(game.lastTurnAt || game.createdAt).getTime();
      const delay = botLockDelayMs(`${game.gameId}-${turnNumber}-${bot.id}`, settings.turnDeadlineHours || 24);
      if (now < turnStart + delay) continue;
    }
    const self = robots.find(r => r.id === bot.id.toString()) as any;
    const res = await getEnemyMove({
      gridSize: settings.gridSize,
      // enemies carries every robot; playerRobot is the bot itself so
      // the planner's opponent list is each other robot exactly once,
      // not an arbitrary (duplicated) opponent in 3+ player games.
      // Only the bot's own queue rides along; every other robot is
      // reduced to its public card count.
      playerRobot: publicRobot(self),
      enemies: robots.map(r => r.id === bot.id.toString() ? r : publicRobot(r)) as any,
      walls: settings.walls, coins: settings.coins, hazards: settings.hazards,
      bullets: settings.bullets || [],
      // Hidden mines: a bot planner only ever sees its own mines.
      mines: (settings.mines || []).filter((m: any) => String(m.ownerId) === bot.id.toString()),
      turnCount: game.currentTurn, coinsToWin: settings.coinsToWin || 10,
      phase: "PROGRAMMING", turn: Team.PLAYER, isThinking: false,
      isTest: settings.isTest,
      specialMoves: normalizeSpecialMoves(settings.specialMoves),
      cardHandSize: normalizeCardHandSize(settings.cardHandSize),
      enabledCards: resolveEnabledCards(settings.enabledCards, settings.specialMoves),
    } as any, bot.id.toString());
    await db.insert(schema.gameMoves).values({
      gameId: game.gameId, playerId: bot.id, turnNumber,
      moves: JSON.stringify({
        commands: (() => {
          const plays = [...((res as any).cardPlays ?? [])];
          return res.commands.map(c => {
            const idx = plays.findIndex((p: any) => p.type === c);
            const play = idx >= 0 ? plays.splice(idx, 1)[0] : null;
            return {
              id: Math.random().toString(36),
              type: c,
              ...(play ? { cardId: play.cardId } : {}),
            };
          });
        })(),
        cardTrashId: res.cardTrashId || null,
      }),
      lockedAt: new Date(),
    });
    locked++;
  }
  return locked;
}
