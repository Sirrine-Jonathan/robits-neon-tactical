import { describe, it, expect } from "vitest";
import { executeTurn } from "./rules";
import { BattleState, CommandType, Direction, RobotState, Team } from "../types";

// Rotators and magnets resolve once per register, after every
// player has executed that register. These tests pin the
// player-order independence that timing exists for: swapping
// who is first in player order must not change any player's
// rotator/magnet outcome.

const robot = (
  id: string,
  x: number,
  y: number,
  facing: Direction,
  hand: RobotState["cardHand"] = [],
): RobotState => ({
  id,
  name: id.toUpperCase(),
  team: Team.PLAYER,
  position: { x, y },
  facing,
  coins: 0,
  currentHp: 100,
  maxHp: 100,
  color: "cyan",
  skipCommandFlag: false,
  cardHand: hand,
});

const battle = (
  order: RobotState[],
  hazards: BattleState["hazards"],
  extra: Partial<BattleState> = {},
): BattleState =>
  ({
    gridSize: 12,
    coinsToWin: 10,
    turn: Team.PLAYER,
    phase: "PROGRAMMING",
    isThinking: false,
    playerRobot: order[0],
    enemies: order.slice(1),
    walls: [],
    coins: [],
    hazards,
    turnCount: 1,
    specialMoves: [],
    cardHandSize: 3,
    ...extra,
  }) as BattleState;

const cmd = (type: CommandType, cardId?: string) => ({
  id: `c-${type}-${cardId ?? ""}`,
  type,
  ...(cardId ? { cardId } : {}),
});

const outcome = (state: BattleState) =>
  Object.fromEntries(
    [state.playerRobot, ...state.enemies].map((r) => [
      r.id,
      { position: r.position, facing: r.facing, coins: r.coins },
    ]),
  );

describe("register-end rotator/magnet phase", () => {
  it("magnet: a same-register move onto the magnet blocks the pull in either player order", () => {
    // Magnet at (2,1). A stays beside it at (1,1); B moves west
    // onto the magnet tile in the same register. Under the old
    // per-command sweep, A-first pulled A onto (2,1) before B
    // moved (B's move then failed), while B-first blocked A.
    // Now both orders end register 1 with B on the magnet and
    // A unpulled (blocked, pull not spent). In register 2 B
    // moves north off and A stays, so the phase pulls A.
    const moves = {
      a: [cmd(CommandType.STAY), cmd(CommandType.STAY)],
      b: [cmd(CommandType.MOVE_FORWARD), cmd(CommandType.TURN_RIGHT)],
    };
    // B faces west for register 1, then turns right to north;
    // a third register lets B step off north while A stays.
    moves.b.push(cmd(CommandType.MOVE_FORWARD));
    moves.a.push(cmd(CommandType.STAY));
    // Register 3 is contested: B at (2,0) and A at (1,1) are
    // both beside the magnet. Board order (topmost first)
    // pulls B back in either player order, spending B's pull.
    // Register 4 B steps north again and A, never pulled yet,
    // finally gets the tile.
    moves.b.push(cmd(CommandType.MOVE_FORWARD));
    moves.a.push(cmd(CommandType.STAY));

    const run = (order: RobotState[]) =>
      executeTurn(battle(order, [{ type: "MAGNET", pos: { x: 2, y: 1 } }]), moves, true);

    const aFirst = run([robot("a", 1, 1, Direction.NORTH), robot("b", 3, 1, Direction.WEST)]);
    const bFirst = run([robot("b", 3, 1, Direction.WEST), robot("a", 1, 1, Direction.NORTH)]);

    expect(outcome(aFirst.finalState)).toEqual(outcome(bFirst.finalState));
    expect(outcome(aFirst.finalState)).toEqual({
      a: { position: { x: 2, y: 1 }, facing: Direction.NORTH, coins: 0 },
      b: { position: { x: 2, y: 0 }, facing: Direction.NORTH, coins: 0 },
    });
    const pulls = aFirst.snapshots.filter((s) => s.reason.startsWith("Magnet Pull:"));
    expect(pulls).toHaveLength(2);
    expect(pulls[0].phase).toBe("AFTER_REGISTER");
    expect(pulls[0].commandIndex).toBe(2);
    expect(pulls[1].commandIndex).toBe(3);
  });

  it("rotator: facing does not change mid-register, in either player order", () => {
    // A plays Double Forward north through a clockwise rotator
    // at (2,2). The rotation queues and applies at register
    // end, so both steps go north and A ends at (2,1) facing
    // east, whoever executes first.
    const moves = {
      a: [cmd(CommandType.CARD_DOUBLE_FORWARD, "df")],
      b: [cmd(CommandType.STAY)],
    };
    const run = (order: RobotState[]) =>
      executeTurn(
        battle(order, [{ type: "INSTANT_ROTATOR_CW", pos: { x: 2, y: 2 } }]),
        moves,
        true,
      );
    const aFirst = run([
      robot("a", 2, 3, Direction.NORTH, [{ id: "df", type: CommandType.CARD_DOUBLE_FORWARD }]),
      robot("b", 6, 6, Direction.NORTH),
    ]);
    const bFirst = run([
      robot("b", 6, 6, Direction.NORTH),
      robot("a", 2, 3, Direction.NORTH, [{ id: "df", type: CommandType.CARD_DOUBLE_FORWARD }]),
    ]);
    expect(outcome(aFirst.finalState)).toEqual(outcome(bFirst.finalState));
    expect(outcome(aFirst.finalState).a).toEqual({
      position: { x: 2, y: 1 },
      facing: Direction.EAST,
      coins: 0,
    });
    const rotations = aFirst.snapshots.filter((s) => s.reason.startsWith("Instant Rotate"));
    expect(rotations).toHaveLength(1);
    expect(rotations[0].phase).toBe("AFTER_REGISTER");
  });

  it("conveyor carries a robot into magnet range and the same register phase pulls it", () => {
    const { finalState, snapshots } = executeTurn(
      battle(
        [robot("a", 1, 3, Direction.NORTH)],
        [
          { type: "CONVEYOR", pos: { x: 1, y: 2 }, dir: Direction.EAST },
          { type: "MAGNET", pos: { x: 3, y: 2 } },
        ],
      ),
      { a: [cmd(CommandType.MOVE_FORWARD)] },
      true,
    );
    // Move north onto the belt, belt carries east to (2,2),
    // then the register-end magnet sweep pulls onto (3,2).
    expect(finalState.playerRobot.position).toEqual({ x: 3, y: 2 });
    expect(
      snapshots.some((s) => s.reason.startsWith("Magnet Pull:") && s.phase === "AFTER_REGISTER"),
    ).toBe(true);
  });

  it("a magnet pull onto a co-located rotator does not rotate", () => {
    const { finalState } = executeTurn(
      battle(
        [robot("a", 1, 1, Direction.NORTH)],
        [
          { type: "MAGNET", pos: { x: 2, y: 1 } },
          { type: "INSTANT_ROTATOR_CW", pos: { x: 2, y: 1 } },
        ],
      ),
      { a: [cmd(CommandType.STAY)] },
      true,
    );
    expect(finalState.playerRobot.position).toEqual({ x: 2, y: 1 });
    expect(finalState.playerRobot.facing).toBe(Direction.NORTH);
  });

  it("standing on a rotator and staying does not retrigger it", () => {
    const { finalState, snapshots } = executeTurn(
      battle(
        [robot("a", 2, 2, Direction.NORTH)],
        [{ type: "INSTANT_ROTATOR_CW", pos: { x: 2, y: 2 } }],
      ),
      { a: [cmd(CommandType.STAY), cmd(CommandType.TURN_LEFT)] },
      true,
    );
    expect(finalState.playerRobot.facing).toBe(Direction.WEST);
    expect(snapshots.some((s) => s.reason.startsWith("Instant Rotate"))).toBe(false);
  });
});
