import { RobotState, Position, Hazard } from "../../types";
import { GRID_SIZE } from "../../constants";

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
  let containerClass = `absolute z-50 bg-slate-900/95 border border-cyan-500/50 text-cyan-100 text-xs font-bold p-2 rounded shadow-[0_0_10px_rgba(0,0,0,0.8)] w-32 text-center pointer-events-none backdrop-blur-md`;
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
  hazard?: Hazard
) => {
  if (isWall) return "WALL: Blocks movement.";
  if (hazard) {
    switch (hazard.type) {
      case "COIN_SPAWNER":
        return `SPAWNER: Spawns coin every ${hazard.interval} turns.`;
      case "CONVEYOR":
        return "CONVEYOR: Moves 1 tile when occupied.";
      case "EXPRESS_CONVEYOR":
        return "EXPRESS CONVEYOR: Moves 2 tiles when occupied.";
      case "ROTATOR":
      case "ROTATOR_CW":
      case "ROTATOR_CCW":
        return "ROTATOR: Re-orients robot.";
      case "INSTANT_ROTATOR_CW":
      case "INSTANT_ROTATOR_CCW":
        return "INSTANT ROTATOR: Re-orients immediately on contact.";
      case "PUSHER":
        return "PUSHER: Displacement at turn end.";
      case "WARP":
        return "WARP: Teleport.";
      case "SLICK":
        return "OIL SLICK: Slide on contact.";
      case "SCRAMBLER":
        return "SCRAMBLER: Randomizes robot facing.";
      case "SHOCK":
        return "SHOCK: Skips next command.";
      case "MAGNET":
        return "MAGNET: Pulls adjacent robots.";
      default:
        return "HAZARD: Be careful.";
    }
  }
  if (isCoin) return "COIN: Collect for points.";
  return "CLEAR: Safe to move.";
};
