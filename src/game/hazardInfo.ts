import { HazardType, TurnSequencingMode } from "../types";

export type HazardTiming =
  | "Execution opening"
  | "Execution opening, then on move"
  | "On move"
  | "After each command"
  | "After each register"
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
    timing: "On move",
    description:
      "After a robot moves onto this tile, it moves in the arrow direction when the path is clear; a same-direction belt ahead carries it two tiles, and a turning belt ahead then applies. Chains never form a cycle or point head-on, so a belt always lets go. Blocked by a wall, edge, or robot, it stays on the belt.",
    group: "onMove",
  },
  SLICK: {
    title: "Oil Slick",
    timing: "On move",
    description:
      "After a robot moves onto this tile, it slides one tile in the direction of its momentum, if the path is clear. That is the direction it was travelling, including a conveyor push, not necessarily the way it is facing. With no momentum, it does not slide.",
    group: "onMove",
  },
  WARP: {
    title: "Warp Node",
    timing: "On move",
    description:
      "Warps come in matched pairs with the same color and label. After a robot moves onto this tile, it teleports to the other warp in its pair; inspect the tile for the destination column and row.",
    group: "onMove",
  },
  SHOCK: {
    title: "Lightning",
    timing: "Execution opening, then on move",
    description:
      "Just before execution, every lightning tile rerolls to a fresh open tile that no robot occupies, so last turn's positions cannot be planned around. After move-triggered effects resolve, a robot ending its move here skips its next command in this turn's sequence. Any remaining shock flag clears at the end of the turn.",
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
      "Immediately after each command, pulls any adjacent robot (including diagonals) onto this tile if it is unoccupied. Magnets act topmost row first, then leftmost, scanning robots in player order: if two magnets share an adjacent tile, the first in that order wins, unless its tile is blocked, in which case the next magnet may pull. Each robot can be pulled at most once per turn, so adjacent magnets never chain-pull it and it can move away without being stuck again that turn.",
    group: "onMove",
  },
  CLASSIC_PIT: { title: "Pit", timing: "On move", description: "A robot that enters or is pushed into a pit is destroyed and respawns at its archive next round.", group: "onMove" },
  CLASSIC_EXPRESS: { title: "Express Conveyor", timing: "After each register", description: "Carries a robot two tiles per register in the arrow direction: once with the express belts, then again with all conveyors.", group: "onMove" },
  CLASSIC_GEAR_CW: { title: "Gear (Clockwise)", timing: "After each register", description: "Turns a robot standing here 90 degrees clockwise after each register.", group: "onMove" },
  CLASSIC_GEAR_CCW: { title: "Gear (Counter-clockwise)", timing: "After each register", description: "Turns a robot standing here 90 degrees counter-clockwise after each register.", group: "onMove" },
  CLASSIC_PUSHER: { title: "Pusher", timing: "After each register", description: "Shoves a robot standing here one tile in the arrow direction, but only on the registers printed on the tile.", group: "onMove" },
  CLASSIC_LASER: { title: "Board Laser", timing: "After each register", description: "Fires down the arrow line after each register. Walls block the beam and the first robot in line takes 1 damage. The emitter tile blocks movement.", group: "onMove" },
  CLASSIC_REPAIR: { title: "Repair Tile", timing: "After each register", description: "Ending a register here repairs 1 damage (once per round) and moves your archive here.", group: "onMove" },
  CLASSIC_CHECKPOINT: { title: "Checkpoint", timing: "After each register", description: "Register checkpoints in number order by ending a register on them. Registering one also moves your archive here. The final checkpoint wins the race.", group: "onMove" },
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
