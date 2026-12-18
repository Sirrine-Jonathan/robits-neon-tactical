import React from "react";
import {
  RefreshCw,
  RefreshCcw,
  Zap,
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
  const clipId = React.useId().replace(/[^a-zA-Z0-9]/g, "");
  const stableRandom = pos ? ((pos.x * 7 + pos.y * 13) % 40) / 10 : 0; // Stable 0-4s delay based on coordinates

  switch (effectiveType) {
    case "CONVEYOR": {
      // SINGLE C8: the C8-8 belt, panels, rivets, and rails, with
      // just one arrow per panel at the same small size as one of
      // the twin arrows. Everything is in tile-relative SVG units,
      // so it scales with tile size and zoom. Panels scroll one
      // panel period (40 units) per loop, seamless.
      const panelXs = [-38, 2, 42, 82];
      return (
        <svg
          viewBox="0 0 100 100"
          aria-hidden="true"
          data-testid="conveyor-belt"
          className="h-full w-full"
          style={{ transform: `rotate(${((effectiveDir ?? 1) - 1) * 90}deg)` }}
        >
          <defs>
            <clipPath id={`belt-clip-${clipId}`}>
              <rect x="6" y="26" width="88" height="48" rx="8" />
            </clipPath>
          </defs>
          <rect x="6" y="26" width="88" height="48" rx="8" fill="#1c2742" stroke="#3b4c74" strokeWidth="2" />
          <g clipPath={`url(#belt-clip-${clipId})`}>
            <g
              className="conveyor-panels-scroll"
              style={{ animationDelay: `-${stableRandom * 0.375}s` }}
            >
              {panelXs.map((x) => (
                <g key={x} data-testid="conveyor-panel">
                  <rect x={x} y="32" width="36" height="36" rx="4" fill="#26355c" stroke="#4a6196" strokeWidth="2" />
                  {[
                    [x + 6, 38],
                    [x + 30, 38],
                    [x + 6, 62],
                    [x + 30, 62],
                  ].map(([cx, cy]) => (
                    <circle key={`${cx}-${cy}`} cx={cx} cy={cy} r="2.2" fill="#9fc6ff" />
                  ))}
                  <path
                    data-testid="conveyor-arrow"
                    fill="#ffd34d"
                    d={`M${x + 18 - 7.2} ${50 - 7.92} L${x + 18 + 7.92} 50 L${x + 18 - 7.2} ${50 + 7.92} L${x + 18 - 2.16} 50 Z`}
                  />
                </g>
              ))}
            </g>
          </g>
          <path d="M10 30h80M10 70h80" fill="none" stroke="#38c8f0" strokeWidth="2.5" strokeLinecap="round" opacity="0.85" />
        </svg>
      );
    }
    case "COIN_SPAWNER": {
      // SP15S (simplified): the rounded-square arc on its own over
      // a faint track, wall-tile color, sweeping clockwise from
      // top center as turns elapse. No glow, no ghost slot, center
      // empty except a centered motionless coin when one is ready.
      // Coin present and spawn-due are the same coin state (full
      // square). Blocked is a full square with a red X badge, no
      // robot glyph.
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
      const scheduleDescription = waitingForClear
        ? "Waiting for this tile to clear. The spawn interval restarts after it becomes empty."
        : hasCoin
          ? "Coin spawner with a coin ready to collect."
          : turnsUntilSpawn !== undefined
            ? `Next coin spawns in ${countdown} at execution opening. A robot occupying this tile when the coin is due collects it automatically.`
            : "Coin spawner schedule unavailable.";
      const coinReady = Boolean(hasCoin) || turnsUntilSpawn === 0;
      const progress =
        coinReady || waitingForClear || interval === undefined || turnsUntilSpawn === undefined
          ? 1
          : Math.min(1, Math.max(0, 1 - turnsUntilSpawn / interval));
      const squarePath =
        "M50 12 H79 Q88 12 88 21 V79 Q88 88 79 88 H21 Q12 88 12 79 V21 Q12 12 21 12 Z";
      return (
        <div
          className="flex items-center justify-center relative w-full h-full"
          title={scheduleDescription}
          role="img"
          aria-label={scheduleDescription}
        >
          <svg
            viewBox="0 0 100 100"
            aria-hidden="true"
            data-testid="spawner-ring"
            className="absolute left-1/2 top-1/2 h-full w-full -translate-x-1/2 -translate-y-1/2"
          >
            <path
              d={squarePath}
              fill="none"
              strokeWidth="4.5"
              className="stroke-slate-400"
              opacity="0.18"
            />
            <path
              data-testid="spawner-progress"
              d={squarePath}
              fill="none"
              strokeWidth="4.5"
              strokeLinecap="round"
              pathLength={100}
              strokeDasharray={`${progress * 100} 100`}
              className="stroke-slate-400"
            />
            {waitingForClear && (
              <g data-testid="spawner-blocked-badge">
                <circle cx="82" cy="18" r="11" fill="#e5484d" />
                <path
                  d="M77.5 13.5 L86.5 22.5 M86.5 13.5 L77.5 22.5"
                  stroke="#fff"
                  strokeWidth="3"
                  strokeLinecap="round"
                />
              </g>
            )}
          </svg>
        </div>
      );
    }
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
    case "SLICK": {
      // OD2: no puddle, no landing puddle. Two drops, the larger
      // twice the size of the smaller, staggered in timing, fall
      // in from off the top of the tile and land at the top of the
      // bottom third, flattening fast. The cycle is short and the
      // drops overlap, so the tile is rarely empty.
      const dropPath =
        "M12 2.5c.8 3.4 5.6 7.2 5.6 11.4a5.6 5.6 0 1 1-11.2 0C6.4 9.7 11.2 5.9 12 2.5z";
      const drops = [
        { testId: "slick-drop-large", left: "42%", width: "26%", land: "68%", delay: "0s" },
        { testId: "slick-drop-small", left: "58%", width: "13%", land: "235%", delay: "-0.28s" },
      ];
      return (
        <span
          aria-hidden="true"
          className="hazard-anim-slick relative block overflow-hidden"
          style={{ width: size === "60%" ? "100%" : size, height: size === "60%" ? "100%" : size }}
        >
          {drops.map((drop) => (
            <svg
              key={drop.testId}
              data-testid={drop.testId}
              viewBox="0 0 24 24"
              fill="black"
              stroke="white"
              strokeWidth={1.6}
              strokeLinecap="round"
              strokeLinejoin="round"
              className="slick-drip absolute top-0 fill-black stroke-white"
              style={
                {
                  left: drop.left,
                  width: drop.width,
                  animationDelay: drop.delay,
                  "--slick-land": drop.land,
                } as React.CSSProperties
              }
            >
              <path d={dropPath} />
            </svg>
          ))}
        </span>
      );
    }
    case "SHOCK":
      // S2R Electric Flicker: the original bolt, quiet most of the
      // cycle, then a short flicker burst with a slight jitter.
      return (
        <Zap
          size={size}
          fill="currentColor"
          className="text-yellow-300 hazard-anim-shock"
        />
      );
    case "MAGNET":
      return <Magnet size={size} className="text-purple-400 hazard-anim-magnet" />;
    default:
      return null;
  }
};

export default HazardIcon;
