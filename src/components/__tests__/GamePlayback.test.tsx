import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import GamePlayback from "../GamePlayback";
import { Direction, Team } from "../../types";

const robot = (id: string, name: string, x: number, y: number, facing: Direction, color: string) => ({
  id, name, team: Team.PLAYER, position: { x, y }, facing, coins: 1,
  color, maxHp: 10, currentHp: 10, skipCommandFlag: false,
});

const board = {
  gridSize: 4, coinsToWin: 10, turn: Team.PLAYER, phase: "PROGRAMMING",
  isThinking: false, turnCount: 2, turnSequencing: "INTERLEAVED",
  playerRobot: robot("1", "Alpha", 0, 0, Direction.NORTH, "cyan"),
  enemies: [robot("2", "Beta", 3, 3, Direction.WEST, "fuchsia")],
  walls: [{ x: 1, y: 1 }], coins: [{ x: 2, y: 2 }],
  hazards: [
    { type: "CONVEYOR", pos: { x: 0, y: 1 }, dir: Direction.EAST },
    { type: "COIN_SPAWNER", pos: { x: 2, y: 2 }, interval: 5, nextSpawnTurn: 4 },
  ],
  bullets: [], mines: [],
} as any;

const history = [{
  turnNumber: 2,
  executionLog: [
    {
      reason: "INITIAL",
      robots: [robot("1", "Alpha", 0, 0, Direction.NORTH, "cyan"), robot("2", "Beta", 3, 3, Direction.WEST, "fuchsia")],
      coins: [{ x: 2, y: 2 }], bullets: [], mines: [],
      walls: board.walls, hazards: board.hazards,
    },
    {
      reason: "Laser fired",
      robots: [robot("1", "Alpha", 0, 2, Direction.EAST, "cyan"), robot("2", "Beta", 3, 2, Direction.WEST, "fuchsia")],
      coins: [{ x: 2, y: 2 }],
      bullets: [{ id: "b1", ownerId: "1", pos: { x: 1, y: 0 }, direction: Direction.SOUTH }],
      mines: [
        { id: "m1", ownerId: "2", pos: { x: 3, y: 0 }, armed: true },
        { id: "m2", ownerId: "1", pos: { x: 0, y: 3 }, armed: true },
      ],
      walls: board.walls, hazards: board.hazards,
      effect: { kind: "LASER", robotId: "1", from: { x: 0, y: 2 }, tiles: [{ x: 1, y: 2 }, { x: 2, y: 2 }, { x: 3, y: 2 }], hitIds: ["2"], blockedIds: [] },
    },
  ],
}] as any;

describe("GamePlayback", () => {
  it("renders completed-match playback with the real board tiles", () => {
    render(<GamePlayback history={history} gridSize={4} board={board} />);
    expect(screen.getByTestId("game-grid")).toBeTruthy();
    expect(screen.getByTestId("tile-1-1").getAttribute("aria-label")).toMatch(/wall/i);
    expect(screen.getByTestId("tile-0-1").getAttribute("aria-label")).toMatch(/conveyor/i);
    expect(screen.getByTestId("tile-2-2").getAttribute("aria-label")).toMatch(/coin.*coin spawner|coin spawner.*coin/i);
    expect(screen.getByTestId("robot-1")).toBeTruthy();
    expect(screen.getByTestId("robot-2")).toBeTruthy();
  });

  it("shows snapshot facing, bullets, own mine marker, and effects; other mines stay hidden", () => {
    render(<GamePlayback history={history} gridSize={4} board={board} />);
    fireEvent.click(screen.getByRole("button", { name: "Next step" }));
    expect(screen.getByTestId("tile-0-2").getAttribute("aria-label")).toMatch(/Alpha, facing East/i);
    // Laser overlay redraws the shooter above the beam, facing East.
    expect(screen.getByTestId("laser-robot-1").style.transform).toContain("rotate(90deg)");
    expect(screen.getByTestId("bullet-tile")).toBeTruthy();
    // Only the viewer's own mine marker renders; Beta's hidden
    // mine at column 4, row 1 must not appear or be announced.
    expect(screen.getAllByTestId("mine")).toHaveLength(1);
    expect(screen.getByTestId("tile-0-3").getAttribute("aria-label")).toMatch(/your armed hidden mine/i);
    expect(screen.getByTestId("tile-3-0").getAttribute("aria-label")).not.toMatch(/mine/i);
    expect(screen.getByTestId("laser-beam")).toBeTruthy();
  });
});

describe("spectator playback", () => {
  it("does not call the first recorded robot 'your robit' without a viewer roster", () => {
    const { walls, hazards, gridSize, coinsToWin } = board;
    render(<GamePlayback history={history} gridSize={4} board={{ walls, hazards, gridSize, coinsToWin }} />);
    expect(screen.getByTestId("tile-0-0").getAttribute("aria-label")).toMatch(/robit Alpha/i);
    expect(screen.getByTestId("tile-0-0").getAttribute("aria-label")).not.toMatch(/your robit/i);
  });
});
