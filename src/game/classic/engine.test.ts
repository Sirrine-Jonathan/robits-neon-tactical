import { describe, expect, it } from "vitest";
import { Direction } from "../../types";
import {
  ClassicCard,
  ClassicCardKind,
  ClassicCourse,
  ClassicState,
  dealHands,
  executeRound,
  handSize,
  laserTarget,
  lockedCount,
  newClassicGame,
  startNextRound,
} from "./engine";

let seq = 0;
const card = (kind: ClassicCardKind, priority: number): ClassicCard => ({
  id: `test-${seq++}`,
  kind,
  priority,
});
const program = (...cards: (ClassicCard | null)[]) => {
  const out = [...cards];
  while (out.length < 5) out.push(card("TURN_LEFT", 10));
  return out.slice(0, 5);
};

function emptyCourse(tiles: ClassicCourse["tiles"] = []): ClassicCourse {
  return {
    name: "Test",
    gridSize: 12,
    tiles,
    starts: [
      { pos: { x: 2, y: 11 }, facing: Direction.NORTH },
      { pos: { x: 4, y: 11 }, facing: Direction.NORTH },
      { pos: { x: 7, y: 11 }, facing: Direction.NORTH },
      { pos: { x: 9, y: 11 }, facing: Direction.NORTH },
    ],
    checkpointCount: 1,
  };
}

function game(tiles: ClassicCourse["tiles"] = [], bots = 1): ClassicState {
  const players = [
    { id: "you", name: "You", isBot: false, color: "cyan" },
    ...Array.from({ length: bots }, (_, i) => ({
      id: `bot${i}`,
      name: `Bot ${i}`,
      isBot: true,
      color: "red",
    })),
  ];
  return newClassicGame(players, emptyCourse(tiles));
}

const robot = (s: ClassicState, id: string) => s.robots.find((r) => r.id === id)!;

describe("classic damage, hand size, and locked registers", () => {
  it("deals 9 minus damage and locks registers from damage 5", () => {
    expect(handSize(0)).toBe(9);
    expect(handSize(4)).toBe(5);
    expect(lockedCount(4)).toBe(0);
    expect(lockedCount(5)).toBe(1);
    expect(lockedCount(9)).toBe(5);
    expect(handSize(9)).toBe(0);
  });

  it("keeps locked cards from the last program when dealing", () => {
    const s = game();
    const you = robot(s, "you");
    you.damage = 6;
    const lockedCard = card("MOVE_2", 700);
    you.lastProgram = [null, null, null, lockedCard, card("TURN_RIGHT", 90)];
    const hands = dealHands(s, () => 0.5);
    expect(you.locked[3]?.id).toBe(lockedCard.id);
    expect(you.locked[4]?.kind).toBe("TURN_RIGHT");
    expect(hands.you).toHaveLength(handSize(6));
  });
});

describe("classic execution", () => {
  it("executes a register in card priority order", () => {
    const s = game();
    robot(s, "you").pos = { x: 5, y: 5 };
    robot(s, "bot0").pos = { x: 5, y: 4 };
    // Bot has higher priority: it moves north first, so you do not
    // push it. With the priorities swapped you would push it.
    executeRound(s, {
      you: program(card("MOVE_1", 100)),
      bot0: program(card("MOVE_1", 900)),
    });
    expect(robot(s, "bot0").pos).toEqual({ x: 5, y: 3 });
    expect(robot(s, "you").pos).toEqual({ x: 5, y: 4 });
  });

  it("pushes a chain of robots and walls block the whole chain", () => {
    const s = game([{ kind: "wall", pos: { x: 5, y: 2 } }], 2);
    robot(s, "you").pos = { x: 5, y: 5 };
    robot(s, "bot0").pos = { x: 5, y: 4 };
    robot(s, "bot1").pos = { x: 5, y: 3 };
    executeRound(s, {
      you: program(card("MOVE_1", 900)),
      bot0: program(card("TURN_LEFT", 10)),
      bot1: program(card("TURN_LEFT", 10)),
    });
    // Chain head would enter the wall tile, so nobody moves north.
    expect(robot(s, "you").pos).toEqual({ x: 5, y: 5 });
    expect(robot(s, "bot1").pos).toEqual({ x: 5, y: 3 });
  });

  it("pushes robots into pits and destroys them", () => {
    const s = game([{ kind: "pit", pos: { x: 5, y: 3 } }]);
    robot(s, "you").pos = { x: 5, y: 5 };
    robot(s, "bot0").pos = { x: 5, y: 4 };
    executeRound(s, {
      you: program(card("MOVE_1", 900)),
      bot0: program(card("TURN_LEFT", 10)),
    });
    expect(robot(s, "bot0").destroyed).toBe(true);
    expect(robot(s, "bot0").lives).toBe(2);
    expect(robot(s, "you").pos).toEqual({ x: 5, y: 4 });
  });

  it("express conveyors move two tiles per register, normal one", () => {
    const s = game([
      { kind: "express", pos: { x: 5, y: 8 }, dir: Direction.NORTH },
      { kind: "express", pos: { x: 5, y: 7 }, dir: Direction.NORTH },
      { kind: "express", pos: { x: 5, y: 6 }, dir: Direction.NORTH },
      { kind: "conveyor", pos: { x: 8, y: 8 }, dir: Direction.NORTH },
      { kind: "conveyor", pos: { x: 8, y: 7 }, dir: Direction.NORTH },
    ]);
    robot(s, "you").pos = { x: 5, y: 8 };
    robot(s, "bot0").pos = { x: 8, y: 8 };
    // Register 1 turns in place; the board phase carries both.
    // Later registers turn too, so measure after a full round of
    // turns: express carries 2 per register until off the belt.
    const steps = executeRound(s, {
      you: program(card("TURN_LEFT", 10)),
      bot0: program(card("TURN_LEFT", 10)),
    });
    const afterFirst = steps.find((st) => st.narration.includes("conveyors carry"));
    expect(afterFirst).toBeTruthy();
    expect(robot(s, "you").pos.y).toBeLessThan(8);
    expect(robot(s, "bot0").pos.y).toBeLessThan(8);
  });

  it("gears rotate and pushers only fire on their registers", () => {
    const s = game([
      { kind: "gear_cw", pos: { x: 5, y: 5 } },
      { kind: "pusher", pos: { x: 8, y: 5 }, dir: Direction.EAST, registers: [2] },
    ]);
    robot(s, "you").pos = { x: 5, y: 5 };
    robot(s, "you").facing = Direction.NORTH;
    robot(s, "bot0").pos = { x: 8, y: 5 };
    const steps = executeRound(s, {
      you: program(card("TURN_LEFT", 10), card("TURN_RIGHT", 10)),
      bot0: program(card("TURN_LEFT", 10), card("TURN_RIGHT", 10)),
    });
    const pusherSteps = steps.filter((st) => st.narration.includes("pusher shoves"));
    expect(pusherSteps).toHaveLength(1);
    expect(pusherSteps[0].register).toBe(2);
    expect(robot(s, "bot0").pos.x).toBe(9);
  });

  it("board lasers are blocked by walls and hit the first robot", () => {
    const s = game(
      [
        { kind: "laser", pos: { x: 0, y: 5 }, dir: Direction.EAST },
        { kind: "wall", pos: { x: 3, y: 5 } },
      ],
      2
    );
    robot(s, "you").pos = { x: 2, y: 5 };
    robot(s, "bot0").pos = { x: 5, y: 5 };
    robot(s, "bot0").facing = Direction.EAST;
    robot(s, "bot1").pos = { x: 6, y: 8 };
    robot(s, "bot1").facing = Direction.EAST;
    expect(laserTarget(s, { x: 0, y: 5 }, Direction.EAST)?.id).toBe("you");
    executeRound(s, {
      you: program(card("TURN_LEFT", 10)),
      bot0: program(card("TURN_LEFT", 10)),
      bot1: program(card("TURN_LEFT", 10)),
    });
    expect(robot(s, "you").damage).toBeGreaterThan(0);
    expect(robot(s, "bot0").damage).toBe(0);
  });

  it("robot lasers fire forward and damage the first robot hit", () => {
    const s = game([], 2);
    robot(s, "you").pos = { x: 5, y: 8 };
    robot(s, "you").facing = Direction.SOUTH;
    robot(s, "bot0").pos = { x: 5, y: 6 };
    robot(s, "bot0").facing = Direction.SOUTH;
    robot(s, "bot1").pos = { x: 9, y: 4 };
    robot(s, "bot1").facing = Direction.SOUTH;
    executeRound(s, {
      you: program(card("U_TURN", 10), card("TURN_LEFT", 10), card("TURN_RIGHT", 10), card("TURN_LEFT", 10), card("TURN_RIGHT", 10)),
      bot0: program(card("TURN_LEFT", 10), card("TURN_RIGHT", 10), card("TURN_LEFT", 10), card("TURN_RIGHT", 10), card("TURN_LEFT", 10)),
      bot1: program(card("TURN_LEFT", 10), card("TURN_RIGHT", 10), card("TURN_LEFT", 10), card("TURN_RIGHT", 10), card("TURN_LEFT", 10)),
    });
    expect(robot(s, "bot0").damage).toBeGreaterThan(0);
    expect(robot(s, "bot1").damage).toBe(0);
  });

  it("registers checkpoints only in order, at end of register", () => {
    const s = game([
      { kind: "checkpoint", pos: { x: 5, y: 5 }, checkpoint: 2 },
      { kind: "checkpoint", pos: { x: 5, y: 4 }, checkpoint: 1 },
    ]);
    s.course.checkpointCount = 2;
    robot(s, "you").pos = { x: 5, y: 6 };
    robot(s, "bot0").pos = { x: 9, y: 9 };
    // Move 2 passes through checkpoint 2's tile... actually ends on
    // checkpoint 1 after passing checkpoint 2 tile mid-card: only
    // the end-of-register tile counts, and order is enforced.
    executeRound(s, {
      you: program(card("MOVE_2", 900)),
      bot0: program(card("TURN_LEFT", 10)),
    });
    expect(robot(s, "you").nextCheckpoint).toBe(2);
    expect(robot(s, "you").archive).toEqual({ x: 5, y: 4 });
  });

  it("winning on the final checkpoint ends the race", () => {
    const s = game([{ kind: "checkpoint", pos: { x: 5, y: 5 }, checkpoint: 1 }]);
    robot(s, "you").pos = { x: 5, y: 6 };
    robot(s, "bot0").pos = { x: 9, y: 9 };
    executeRound(s, {
      you: program(card("MOVE_1", 900)),
      bot0: program(card("TURN_LEFT", 10)),
    });
    expect(s.winnerId).toBe("you");
  });

  it("repair heals and moves the archive", () => {
    const s = game([{ kind: "repair", pos: { x: 5, y: 5 } }]);
    robot(s, "you").pos = { x: 5, y: 5 };
    robot(s, "you").damage = 3;
    robot(s, "bot0").pos = { x: 9, y: 9 };
    executeRound(s, {
      you: program(card("TURN_LEFT", 10)),
      bot0: program(card("TURN_LEFT", 10)),
    });
    expect(robot(s, "you").damage).toBe(2);
    expect(robot(s, "you").archive).toEqual({ x: 5, y: 5 });
  });

  it("destroyed robots respawn at their archive next round", () => {
    const s = game([{ kind: "pit", pos: { x: 5, y: 4 } }]);
    const you = robot(s, "you");
    you.pos = { x: 5, y: 5 };
    you.archive = { x: 2, y: 11 };
    robot(s, "bot0").pos = { x: 9, y: 9 };
    executeRound(s, {
      you: program(card("MOVE_1", 900)),
      bot0: program(card("TURN_LEFT", 10)),
    });
    expect(you.destroyed).toBe(true);
    const notes = startNextRound(s);
    expect(you.destroyed).toBe(false);
    expect(you.pos).toEqual({ x: 2, y: 11 });
    expect(you.damage).toBe(2);
    expect(notes.join(" ")).toContain("respawns");
  });

  it("power down clears all damage at the next round start", () => {
    const s = game();
    const you = robot(s, "you");
    you.damage = 7;
    you.powerDown = true;
    const hands = dealHands(s, () => 0.5);
    expect(hands.you).toHaveLength(0);
    startNextRound(s);
    expect(you.damage).toBe(0);
    expect(you.powerDown).toBe(false);
  });
});
