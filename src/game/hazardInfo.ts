import { HazardType, TurnSequencingMode } from "../types";

export type HazardTiming =
  | "Execution opening"
  | "On move"
  | "Global turn-end";

export interface HazardInfo {
  title: string;
  timing: HazardTiming;
  description: string;
  group: "static" | "onMove" | "global";
}

const hazardInfo: Partial<Record<HazardType, HazardInfo>> = {
  COIN_SPAWNER: {
    title: "Credit Spawner",
    timing: "Execution opening",
    description:
      "The tile indicator counts down the turns until its next coin. At execution opening, a due coin appears here or is collected automatically if a robot occupies this tile. If waiting for the tile to clear, its schedule restarts after it becomes empty.",
    group: "static",
  },
  CONVEYOR: {
    title: "Standard Conveyor",
    timing: "On move",
    description:
      "After a robot moves onto this tile, it moves in the arrow direction when the path is clear. Conveyor chains can carry it farther.",
    group: "onMove",
  },
  SLICK: {
    title: "Oil Slick",
    timing: "On move",
    description:
      "After a robot moves onto this tile, it slides one tile using its movement direction (or facing if it arrived by another effect), if the path is clear.",
    group: "onMove",
  },
  WARP: {
    title: "Warp Node",
    timing: "On move",
    description:
      "After a robot moves onto this tile, it teleports to an available warp tile. The destination can vary when multiple warps are available.",
    group: "onMove",
  },
  SHOCK: {
    title: "System Shock",
    timing: "On move",
    description:
      "After move-triggered effects resolve, a robot here skips its next command in this turn's sequence. Any remaining shock flag clears at global turn-end.",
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
    timing: "Global turn-end",
    description:
      "Once, at the end of the turn, pulls any adjacent robot (including diagonals) onto this tile if it is unoccupied. Passing next to a magnet mid-turn does nothing, so it never sticks a robot in place between commands.",
    group: "global",
  },
  PUSHER: {
    title: "Pusher",
    timing: "Global turn-end",
    description:
      "After the end-of-turn magnet sweep, pushes a robot here one tile in the arrow direction if the destination is clear.",
    group: "global",
  },
  ROTATOR: {
    title: "Rotator",
    timing: "Global turn-end",
    description:
      "After the end-of-turn magnet sweep, turns a robot here 90° in the indicated direction.",
    group: "global",
  },
  ROTATOR_CW: {
    title: "Rotator (Clockwise)",
    timing: "Global turn-end",
    description: "At global turn-end, turns a robot here 90° clockwise.",
    group: "global",
  },
  ROTATOR_CCW: {
    title: "Rotator (Counter-clockwise)",
    timing: "Global turn-end",
    description: "At global turn-end, turns a robot here 90° counter-clockwise.",
    group: "global",
  },
  SCRAMBLER: {
    title: "Scrambler",
    timing: "Global turn-end",
    description:
      "After pushers and rotators, randomizes the facing direction of a robot here.",
    group: "global",
  },
};

export const getHazardInfo = (
  type: HazardType,
  _turnSequencing?: TurnSequencingMode
): HazardInfo => {
  return (
    hazardInfo[type] ?? {
      title: type,
      timing: "On move",
      description: "Hazard effect occurs when triggered.",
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
    ],
  },
  {
    id: "global",
    title: "Global Turn-end",
    items: ["MAGNET", "PUSHER", "ROTATOR", "ROTATOR_CW", "ROTATOR_CCW", "SCRAMBLER"],
  },
];
