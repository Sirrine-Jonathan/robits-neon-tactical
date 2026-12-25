import { HazardType, TurnSequencingMode } from "../types";

export type HazardTiming =
  | "Execution opening"
  | "Execution opening, then on move"
  | "On move"
  | "After each register"
  | "After each command"
  | "Removed";

export interface HazardInfo {
  title: string;
  timing: HazardTiming;
  description: string;
  group: "static" | "onMove";
}

const hazardInfo: Partial<Record<HazardType, HazardInfo>> = {
  COIN_SPAWNER: {
    title: "Credit Spawner",
    timing: "Execution opening",
    description:
      "All coins come from spawners, spread fairly across the board so no start has a coin on its doorstep. Most spawners start preloaded with a coin; the rest count down, and schedules are staggered so due turns do not bunch up. The segmented square fills one segment per elapsed turn, so the unfilled segments are the turns left (reloads take 3-7 turns); a full square with a coin centered on it is ready to collect. At execution opening, a due coin appears here or is collected automatically if a robot occupies this tile. If waiting for the tile to clear, its schedule restarts after it becomes empty.",
    group: "static",
  },
  CONVEYOR: {
    title: "Standard Conveyor",
    timing: "After each register",
    description:
      "After every robot has run that register, each robot standing on a conveyor rides one tile in the arrow direction. Landing on another belt waits until the next register, so you can ride it or program a move off. Turning belts never rotate your facing. Blocked by a wall, edge, or robot, it stays on the belt. Belt tiles scroll only while conveyors are carrying robits, and riders glide along instead of snapping.",
    group: "onMove",
  },
  SLICK: {
    title: "Oil Slick",
    timing: "On move",
    description:
      "After a robot moves onto this tile, it slides one tile in the direction of its momentum, if the path is clear. That is the direction it was travelling, including a conveyor ride, not necessarily the way it is facing. With no momentum, it does not slide.",
    group: "onMove",
  },
  WARP: {
    title: "Warp Node",
    timing: "On move",
    description:
      "Board warps come in matched pairs with the same color and border style. After a robot moves onto this tile, it teleports to the other warp in its pair; inspect the tile for the destination column and row. Player-placed Warp Alpha/Beta/Gamma endpoints are different: Endpoints go only on empty tiles: apart from you standing there, no wall, hazard, coin, bullet, other robot, or existing warp. If the tile is not empty the card returns to your hand. Placed pairs use reserved colors with a letter badge (Alpha white double border, Beta blue dashed, Gamma lime dotted), distinct from board warps.",
    group: "onMove",
  },
  SHOCK: {
    title: "Lightning",
    timing: "Execution opening, then on move",
    description:
      "After everyone locks in, every lightning tile rerolls to a fresh open tile that no robot occupies, appears before the first move, and stays active throughout execution, so last turn's positions cannot be planned around. A robot ending a move or magnet pull here skips its next command in this turn's sequence. Passing through on a conveyor does not shock. Any remaining shock flag clears at the end of the turn.",
    group: "onMove",
  },
  INSTANT_ROTATOR_CW: {
    title: "Instant Rotator (Clockwise)",
    timing: "On move",
    description: "Immediately turns a robot 90° clockwise when it reaches this tile.",
    group: "onMove",
  },
  INSTANT_ROTATOR_CCW: {
    title: "Instant Rotator (Counter-clockwise)",
    timing: "On move",
    description: "Immediately turns a robot 90° counter-clockwise when it reaches this tile.",
    group: "onMove",
  },
  MAGNET: {
    title: "Magnet",
    timing: "After each command",
    description:
      "Immediately after each command, pulls any robot on one of the 8 neighboring tiles (including diagonals) onto this tile if it is unoccupied. Select the magnet to highlight that pull zone. Magnets act topmost row first, then leftmost, scanning robots in player order: if two magnets share an adjacent tile, the first in that order wins, unless its tile is occupied, walled, or sealed off by walls on both sides of a diagonal corner, in which case the next magnet may pull and the blocked pull does not use up the robot's pull. Each robot can be pulled at most once per turn, so adjacent magnets never chain-pull it and it can move away without being stuck again that turn. A shield does not block a magnet pull. The pull collects a coin here and can land on a mine, bullet, or lightning, but does not trigger conveyor, oil, warp, or rotator effects co-located here.",
    group: "onMove",
  },
};

export const getHazardInfo = (
  type: HazardType | string,
  _turnSequencing?: TurnSequencingMode
): HazardInfo => {
  return (
    hazardInfo[type as HazardType] ?? {
      // Boards saved before a hazard type was removed can still
      // carry it; it is inert and drops out after the next turn.
      title: "Removed hazard",
      timing: "Removed",
      description: "This hazard is no longer in the game and has no effect.",
      group: "onMove",
    }
  );
};

export const HAZARD_INFO_GROUPS: Array<{
  id: HazardInfo["group"];
  title: string;
  items: HazardType[];
}> = [
  { id: "static", title: "Spawner Timing", items: ["COIN_SPAWNER"] },
  {
    id: "onMove",
    title: "On Move",
    items: [
      "CONVEYOR",
      "SLICK",
      "WARP",
      "SHOCK",
      "INSTANT_ROTATOR_CW",
      "INSTANT_ROTATOR_CCW",
      "MAGNET",
    ],
  },
];
