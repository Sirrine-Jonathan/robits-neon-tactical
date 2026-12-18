import React from "react";
import {
  RefreshCw,
  RefreshCcw,
  Zap,
  Circle,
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
  isOccupied: _isOccupied,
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
          {/* Chevrons sized in percentages of the tile, so the
              belt scales with tile size at any grid/zoom. The
              column is two tiles tall with a three-chevron period
              per tile, so the -50% scroll loop is seamless. */}
          <div
            data-testid="conveyor-belt"
            className="flex h-[200%] w-full shrink-0 flex-col items-center animate-conveyor-scroll"
            style={{
              animationDuration: "16s",
              animationDelay: `-${stableRandom * 4}s`,
              willChange: "transform",
            }}
          >
            {[...Array(6)].map((_, i) => (
              <div key={i} className="flex flex-1 items-center justify-center">
                <svg
                  viewBox="0 0 24 24"
                  fill="currentColor"
                  aria-hidden="true"
                  className="aspect-square h-[62%]"
                >
                  <path d="M12 4 L21 20 L3 20 Z" />
                </svg>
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
          role="img"
          aria-label={scheduleDescription}
        >
          <span
            aria-hidden="true"
            data-testid="spawner-pulse"
            className={`absolute h-[72%] w-[72%] rounded-full border-2 hazard-anim-spawner-ring ${
              waitingForClear ? "border-red-500/50" : "border-yellow-500/50"
            }`}
          />
          <Circle
            size="75%"
            className={`hazard-anim-spawner ${
              waitingForClear ? "text-red-500/50" : "text-yellow-600/50"
            }`}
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
    case "INSTANT_ROTATOR_CW":
      return (
        <RefreshCw
          size={size}
          className="text-cyan-400 hazard-anim-rotator motion-safe:animate-[spin_6s_linear_infinite]"
        />
      );
    case "INSTANT_ROTATOR_CCW":
      return (
        <RefreshCcw
          size={size}
          className="text-cyan-400 hazard-anim-rotator motion-safe:animate-[spin_6s_linear_infinite_reverse]"
        />
      );
    case "WARP": {
      // No rotation: nodes pulse in succession, sending a wave over the line.
      const nodes: Array<[number, number]> = [[4, 17], [8.5, 8], [13, 16], [17.5, 8], [20.5, 13]];
      return (
        <svg
          width={size}
          height={size}
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth={2}
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
          className="text-indigo-500 hazard-anim-warp"
        >
          <polyline points={nodes.map(([x, y]) => `${x},${y}`).join(" ")} opacity={0.55} />
          {nodes.map(([x, y], i) => (
            <circle
              key={i}
              className="warp-node"
              cx={x}
              cy={y}
              r={1.7}
              fill="currentColor"
              style={{ animationDelay: `${i * 0.28}s` }}
            />
          ))}
        </svg>
      );
    }
    case "SLICK":
      // The stationary icon never changes size; one small drip simply
      // falls from the top to the bottom, on repeat.
      return (
        <span
          aria-hidden="true"
          className="hazard-anim-slick relative inline-flex items-center justify-center overflow-visible"
          style={{ width: size, height: size }}
        >
          <svg
            width="100%"
            height="100%"
            viewBox="0 0 24 24"
            fill="black"
            stroke="white"
            strokeWidth={1.6}
            strokeLinecap="round"
            strokeLinejoin="round"
            className="fill-black stroke-white"
          >
            <path d="M7 16.3c2.2 0 4-1.83 4-4.05 0-1.16-.57-2.26-1.71-3.19S7.29 6.75 7 5.3c-.29 1.45-1.14 2.84-2.29 3.76S3 11.1 3 12.25c0 2.22 1.8 4.05 4 4.05z" />
            <path d="M12.56 6.6A10.97 10.97 0 0 0 14 3.02c.5 2.2 2.18 4.06 3.91 5.47 1.05.84 1.64 2.05 1.64 3.43a6.98 6.98 0 0 1-11.91 4.97" />
          </svg>
          {/* The drip is the icon's own small drop element, exact
              same path, rendered smaller and animated falling. The
              viewBox is cropped to that drop's bounds in the
              original 24x24 icon. */}
          <svg
            viewBox="2.2 4.5 9.6 12.6"
            fill="black"
            stroke="white"
            strokeWidth={1.6}
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
            className="slick-drip absolute left-1/2 top-1/2 w-[24%] opacity-0"
            style={{ marginLeft: "-12%", marginTop: "-16%" }}
          >
            <path d="M7 16.3c2.2 0 4-1.83 4-4.05 0-1.16-.57-2.26-1.71-3.19S7.29 6.75 7 5.3c-.29 1.45-1.14 2.84-2.29 3.76S3 11.1 3 12.25c0 2.22 1.8 4.05 4 4.05z" />
          </svg>
        </span>
      );
    case "SHOCK":
      return <Zap size={size} className="text-yellow-300 hazard-anim-shock" />;
    case "MAGNET":
      return <Magnet size={size} className="text-purple-400 hazard-anim-magnet" />;
    default:
      return null;
  }
};

export default HazardIcon;
