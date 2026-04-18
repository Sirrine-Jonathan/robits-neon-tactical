import React from "react";
import {
  Triangle,
  Circle,
  RefreshCw,
  RefreshCcw,
  MoveRight,
  Waypoints,
  Droplets,
  Shuffle,
  Zap,
  Magnet,
} from "lucide-react";
import { Hazard, Direction, Position } from "../../types";
import { DIRECTIONS } from "../../constants";

interface HazardIconProps {
  type: Hazard["type"];
  hazard?: Hazard;
  dir?: Direction;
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
  turnCount,
  hasCoin,
  isOccupied,
  pos,
  size = "60%",
}) => {
  const stableRandom = pos ? ((pos.x * 7 + pos.y * 13) % 40) / 10 : 0; // Stable 0-4s delay based on coordinates

  // Use hazard properties if available, otherwise fallback to props
  const effectiveDir = hazard?.dir ?? dir;
  const effectiveType = hazard?.type ?? type;

  switch (effectiveType) {
    case "CONVEYOR":
    case "EXPRESS_CONVEYOR":
      const isExpress = effectiveType === "EXPRESS_CONVEYOR";
      const iconSize = isExpress ? 10 : 16;
      return (
        <div
          className={`w-full h-full overflow-hidden flex items-center justify-center ${
            isExpress ? "text-cyan-400" : "text-emerald-400"
          }`}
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
                <Triangle size={iconSize} fill="currentColor" strokeWidth={1} />
                {isExpress && (
                  <Triangle
                    size={iconSize}
                    fill="currentColor"
                    strokeWidth={1}
                  />
                )}
              </div>
            ))}
          </div>
        </div>
      );

    case "COIN_SPAWNER":
      const interval = hazard?.interval;
      const nextSpawnTurn = hazard?.nextSpawnTurn;
      const waitingForClear = hazard?.waitingForClear;

      let turnsLeft;
      if (waitingForClear) {
        turnsLeft = interval;
      } else if (nextSpawnTurn !== undefined && turnCount !== undefined) {
        turnsLeft = Math.max(0, nextSpawnTurn - turnCount);
      } else if (interval && turnCount !== undefined) {
        const offset = hazard?.spawnOffset || 0;
        turnsLeft = 1 + offset;
      }

      return (
        <div className="flex items-center justify-center relative w-full h-full">
          <Circle
            size="75%"
            className={
              waitingForClear ? "text-red-500/50" : "text-yellow-600/50"
            }
          />
          {!hasCoin && interval !== undefined && turnsLeft !== undefined && (
            <span
              className={`absolute text-[10px] md:text-xs font-bold ${
                waitingForClear ? "text-red-500" : "text-yellow-500"
              }`}
            >
              {waitingForClear ? "wait" : turnsLeft}
            </span>
          )}
        </div>
      );

    case "ROTATOR":
    case "ROTATOR_CW":
      if (effectiveType === "ROTATOR" && hazard?.clockwise === false)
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
      return <Droplets size={size} className="text-blue-400" />;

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
