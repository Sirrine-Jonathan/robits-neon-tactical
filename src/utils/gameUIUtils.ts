import { RobotState, Position, Hazard, TurnSequencingMode } from "../types";
import { GRID_SIZE } from "../game/utils";
import { getHazardInfo } from "../game/hazardInfo";
import { getWarpPairInfo } from "../game/warps";

export const getRobotSymbol = (robot: RobotState) => {
  const name = robot.name.toUpperCase();
  if (name === "SIGMA") return "Σ";
  if (name === "OMEGA") return "Ω";
  if (name === "DELTA") return "Δ";
  if (name === "ALPHA") return "α";
  return robot.name.charAt(0).toUpperCase();
};

export const getTooltipPosition = (x: number, y: number) => {
  const isTop = y < 3;
  const isLeft = x < 3;
  const isRight = x >= GRID_SIZE - 3;
  let containerClass = `absolute z-[70] bg-slate-900/95 border border-cyan-500/50 text-cyan-100 text-xs font-bold p-2 rounded shadow-[0_0_10px_rgba(0,0,0,0.8)] w-32 text-center pointer-events-auto cursor-pointer backdrop-blur-md`;
  containerClass += isTop ? " top-full mt-2" : " bottom-full mb-2";
  if (isLeft) containerClass += " left-0";
  else if (isRight) containerClass += " right-0";
  else containerClass += " left-1/2 -translate-x-1/2";
  let arrowClass = `absolute w-0 h-0 border-l-[6px] border-l-transparent border-r-[6px] border-r-transparent`;
  arrowClass += isTop
    ? " bottom-full border-b-[6px] border-b-cyan-500/50"
    : " top-full border-t-[6px] border-t-cyan-500/50";
  if (isLeft) arrowClass += " left-4";
  else if (isRight) arrowClass += " right-4";
  else arrowClass += " left-1/2 -translate-x-1/2";
  return { containerClass, arrowClass };
};

export const getTileDescription = (
  pos: Position,
  isWall: boolean,
  isCoin: boolean,
  hazard?: Hazard,
  turnSequencing?: TurnSequencingMode,
  turnCount?: number,
  allHazards?: Hazard[]
) => {
  if (isWall) return "WALL: Blocks movement.";
  if (hazard) {
    const info = getHazardInfo(hazard.type, turnSequencing);
    if (hazard.type === "COIN_SPAWNER") {
      const nextSpawnTurn =
        hazard.nextSpawnTurn ??
        (turnCount !== undefined && hazard.interval
          ? turnCount + 1 + (hazard.spawnOffset || 0)
          : undefined);
      const turnsUntilSpawn =
        nextSpawnTurn !== undefined && turnCount !== undefined
          ? Math.max(0, nextSpawnTurn - turnCount)
          : undefined;
      const countdown =
        turnsUntilSpawn === undefined
          ? "an unknown number of turns"
          : `${turnsUntilSpawn} ${turnsUntilSpawn === 1 ? "turn" : "turns"}`;
      return `CREDIT SPAWNER (${info.timing}): ${
        hazard.waitingForClear
          ? "Waiting for this tile to clear; its spawn interval restarts when empty."
          : `Checks every ${hazard.interval} turns. Next coin in ${countdown}.`
      } If occupied when due, the robot collects the coin automatically.`;
    }
    if (hazard.type === "WARP") {
      const pair = allHazards ? getWarpPairInfo(allHazards, hazard) : null;
      if (pair?.playerPlaced) {
        return pair.active
          ? `PLAYER WARP ${pair.pairLabel?.toUpperCase()} (${info.timing}): ${pair.ownerName ? `${pair.ownerName}'s ` : ""}placed endpoint, ${pair.colorName} with a ${pair.borderStyle} border and letter badge. Teleports to its paired endpoint at column ${pair.destination.x + 1}, row ${pair.destination.y + 1}.`
          : `PLAYER WARP ${pair.pairLabel?.toUpperCase()} (${info.timing}): ${pair.ownerName ? `${pair.ownerName}'s ` : ""}placed endpoint, ${pair.colorName} with a ${pair.borderStyle} border and letter badge. Inert until its pair is placed on an empty tile.`;
      }
      return pair
        ? `WARP (${info.timing}): ${pair.colorName} warp with a ${pair.borderStyle} border. Teleports to its paired ${pair.colorName} ${pair.borderStyle}-border warp at column ${pair.destination.x + 1}, row ${pair.destination.y + 1}.`
        : `${info.title.toUpperCase()} (${info.timing}): ${info.description}`;
    }
    return `${info.title.toUpperCase()} (${info.timing}): ${info.description}`;
  }
  if (isCoin) return "COIN: Collect for points.";
  return "CLEAR: Safe to move.";
};
