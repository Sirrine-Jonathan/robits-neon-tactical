import React from "react";
import {
  Waypoints,
  MoveRight,
  RefreshCw,
  RefreshCcw,
  Triangle,
  Zap,
  Droplets,
  Circle,
  Shuffle,
  Magnet,
} from "lucide-react";
import { Hazard, Direction, Position } from "../types";

interface HazardIconProps {
  type?: Hazard["type"];
  hazard?: Hazard;
  dir?: Direction;
  /** @deprecated Pass the full hazard via `hazard` instead. Kept for existing callers/tests. */
  extra?: Partial<Hazard>;
  turnCount?: number;
  hasCoin?: boolean;
  isOccupied?: boolean;
  pos?: Position;
  size?: string | number;
}

const HazardIcon: React.FC<HazardIconProps> = ({
  type,
  hazard,
  dir,
  extra,
  turnCount,
  hasCoin,
  isOccupied,
  pos,
  size = "60%",
}) => {
  const effectiveType = hazard?.type ?? type;
  const effectiveDir = hazard?.dir ?? dir;
  const details = hazard ?? extra;
  const stableRandom = pos ? ((pos.x * 7 + pos.y * 13) % 40) / 10 : 0; // Stable 0-4s delay based on coordinates

  switch (effectiveType) {
    case "CONVEYOR":
      return (
        <div
          className="w-full h-full overflow-hidden flex items-center justify-center text-emerald-400"
          style={{
            transform: `rotate(${effectiveDir! * 90}deg)`,
          }}
        >
          <div
            className="flex flex-col items-center gap-[3px] animate-conveyor-scroll"
            style={{
              animationDuration: "16s",
              animationDelay: `-${stableRandom * 4}s`,
              willChange: "transform",
            }}
          >
            {[...Array(30)].map((_, i) => (
              <div key={i} className="flex gap-1 flex-shrink-0">
                <Triangle size={16} fill="currentColor" strokeWidth={1} />
              </div>
            ))}
          </div>
        </div>
      );
    case "COIN_SPAWNER":
      const interval = details?.interval;
      const nextSpawnTurn = details?.nextSpawnTurn;
      const waitingForClear = details?.waitingForClear;

      const scheduledTurn =
        nextSpawnTurn !== undefined && turnCount !== undefined
          ? nextSpawnTurn
          : interval && turnCount !== undefined
              ? turnCount + 1 + (details?.spawnOffset || 0)
              : undefined;
      const turnsUntilSpawn =
        scheduledTurn !== undefined && turnCount !== undefined
            ? Math.max(0, scheduledTurn - turnCount)
            : undefined;
      const countdown =
        turnsUntilSpawn === undefined
            ? undefined
            : `${turnsUntilSpawn} ${turnsUntilSpawn === 1 ? "turn" : "turns"}`;
      const label = waitingForClear
        ? "CLEAR"
        : turnsUntilSpawn !== undefined
            ? `T${turnsUntilSpawn}`
            : undefined;
      const scheduleDescription = waitingForClear
        ? "Waiting for this tile to clear. The spawn interval restarts after it becomes empty."
        : turnsUntilSpawn !== undefined
            ? `Next coin spawns in ${countdown} at execution opening. A robot occupying this tile when the coin is due collects it automatically.`
          : "Coin spawner schedule unavailable.";

      return (
        <div
          className="flex items-center justify-center relative w-full h-full"
          title={scheduleDescription}
          aria-label={scheduleDescription}
        >
          <Circle
            size="75%"
            className={
              waitingForClear ? "text-red-500/50" : "text-yellow-600/50"
            }
          />
          {!hasCoin && interval !== undefined && label !== undefined && (
            <span
              aria-hidden="true"
              className={`absolute text-[10px] md:text-xs font-bold ${
                waitingForClear ? "text-red-500" : "text-yellow-500"
              }`}
            >
              {label}
            </span>
          )}
        </div>
      );
    case "ROTATOR":
    case "ROTATOR_CW":
      if (effectiveType === "ROTATOR" && details?.clockwise === false)
        return <RefreshCcw size={size} className="text-fuchsia-500" />;
      return <RefreshCw size={size} className="text-fuchsia-500" />;
    case "ROTATOR_CCW":
      return <RefreshCcw size={size} className="text-fuchsia-500" />;
    case "INSTANT_ROTATOR_CW":
      return (
        <RefreshCw
          size={size}
          className={`text-cyan-400 ${
            isOccupied ? "" : "animate-[spin_6s_linear_infinite]"
          }`}
        />
      );
    case "INSTANT_ROTATOR_CCW":
      return (
        <RefreshCcw
          size={size}
          className={`text-cyan-400 ${
            isOccupied ? "" : "animate-[spin_6s_linear_infinite_reverse]"
          }`}
        />
      );
    case "PUSHER":
      return (
        <MoveRight
          size={size}
          className="text-rose-500"
          style={{ transform: `rotate(${effectiveDir! * 90 - 90}deg)` }}
        />
      );
    case "WARP":
      return <Waypoints size={size} className="text-indigo-500" />;
    case "SLICK":
      return <Droplets size={size} className="fill-black stroke-white" />;
    case "SCRAMBLER":
      return <Shuffle size={size} className="text-orange-400" />;
    case "SHOCK":
      return <Zap size={size} className="text-yellow-300" />;
    case "MAGNET":
      return <Magnet size={size} className="text-purple-400" />;
    default:
      return null;
  }
};

export default HazardIcon;
