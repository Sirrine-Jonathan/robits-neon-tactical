import {
  BattleState,
  RobotState,
  Command,
  CommandType,
  Position,
  Team,
  Hazard,
} from "../../types";
import {
  DIRECTIONS,
  PLAYER_MAX_COMMANDS,
  COINS_TO_WIN,
} from "../../constants";
import {
  processRobotMove,
  applyEndOfTurnRules,
  resolveMagnets,
  updateSpawners,
  SnapshotCallback,
} from "./rules";

export interface ExecutionSnapshot {
  reason: string;
  activePlayerId?: string;
  commandType?: string;
  commandIndex?: number;
  robots: RobotState[];
  coins: Position[];
}

export class TurnOrchestrator {
  /**
   * Executes a full turn simulation.
   * This logic is SHARED between frontend (Arcade) and backend (Multiplayer).
   */
  static executeTurn(
    battle: BattleState,
    allMoves: Record<string, Command[]>,
    isTest: boolean = false
  ): { finalState: BattleState; snapshots: ExecutionSnapshot[] } {
    const snapshots: ExecutionSnapshot[] = [];

    // Local mutable state for simulation
    let pRobot = { ...battle.playerRobot };
    let enemies = battle.enemies.map((e) => ({ ...e }));
    let currentCoins = [...battle.coins];
    let currentHazards = battle.hazards.map((h) => ({ ...h }));
    const allRobots = [pRobot, ...enemies];

    const pushSnapshot = (
      reason: string,
      activeId?: string,
      type?: string,
      cmdIdx?: number
    ) => {
      snapshots.push({
        reason,
        activePlayerId: activeId,
        commandType: type,
        commandIndex: cmdIdx,
        robots: allRobots.map((r) => ({ ...r })),
        coins: [...currentCoins],
      });
    };

    // 1. Update spawners at START of execution
    updateSpawners(
      {
        hazards: currentHazards,
        robots: allRobots,
        coins: currentCoins,
        turnCount: battle.turnCount,
      },
      (reason, activeId, type) => pushSnapshot(reason, activeId, type)
    );

    // 2. Execute Robot Commands
    // The order of execution: Player 1, then AI/Other Players in sequence.
    // In multiplayer, this is determined by player roles.
    for (const robot of allRobots) {
      // Check for win after each robot's full sequence (or even during?)
      // Current rules check after each robot's command queue.
      if (allRobots.some((r) => r.coins >= COINS_TO_WIN)) break;

      const robotMoves = allMoves[robot.id] || [];

      for (let m = 0; m < PLAYER_MAX_COMMANDS; m++) {
        const cmd = robotMoves[m];
        if (!cmd) continue;

        if (robot.skipCommandFlag) {
          robot.skipCommandFlag = false;
          pushSnapshot("Skipped", robot.id, "SKIP", m);
          continue;
        }

        if (cmd.type === CommandType.TURN_LEFT) {
          robot.facing = (robot.facing + 3) % 4;
          pushSnapshot("Turned Left", robot.id, cmd.type, m);
        } else if (cmd.type === CommandType.TURN_RIGHT) {
          robot.facing = (robot.facing + 1) % 4;
          pushSnapshot("Turned Right", robot.id, cmd.type, m);
        } else if (cmd.type === CommandType.MOVE_FORWARD) {
          const delta = DIRECTIONS[robot.facing];
          processRobotMove(
            robot,
            { x: robot.position.x + delta.dx, y: robot.position.y + delta.dy },
            {
              walls: battle.walls,
              hazards: currentHazards,
              allRobots,
              coins: currentCoins,
              isTest,
              turnCount: battle.turnCount,
            },
            (reason, activeId, type) => pushSnapshot(reason, activeId, type, m)
          );
        } else if (cmd.type === CommandType.STAY) {
          pushSnapshot("Stayed", robot.id, cmd.type, m);
        }

        // Mid-sequence win check
        if (allRobots.some((r) => r.coins >= COINS_TO_WIN)) break;
      }

      // 3. Resolve Magnets after each robot's sequence
      resolveMagnets(
        {
          walls: battle.walls,
          hazards: currentHazards,
          allRobots,
          coins: currentCoins,
          isTest,
          turnCount: battle.turnCount,
        },
        (reason, activeId, type) => pushSnapshot(reason, activeId, type)
      );
    }

    // 4. Apply End-of-Turn Rules (Pushers, Rotators, Scramblers)
    if (!allRobots.some((r) => r.coins >= COINS_TO_WIN)) {
      applyEndOfTurnRules(
        allRobots,
        {
          walls: battle.walls,
          hazards: currentHazards,
          turnCount: battle.turnCount,
          coins: currentCoins,
          isTest,
        },
        pushSnapshot
      );
    }

    const finalState: BattleState = {
      ...battle,
      playerRobot: pRobot,
      enemies: enemies,
      coins: currentCoins,
      hazards: currentHazards, // Spawners might have updated state
      phase: "PROGRAMMING",
      turn: Team.PLAYER,
      turnCount: battle.turnCount + 1,
    };

    return { finalState, snapshots };
  }
}
