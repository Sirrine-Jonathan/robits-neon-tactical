import React from "react";
import {
  RefreshCw,
  RefreshCcw,
  Zap,
  Magnet,
} from "lucide-react";
import { Hazard, Direction, Position } from "../types";
import type { WarpPairInfo } from "../game/warps";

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
  warpPair?: WarpPairInfo | null;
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
  warpPair,
}) => {
  const effectiveType = hazard?.type ?? type;
  const effectiveDir = hazard?.dir ?? dir;
  const details = hazard ?? extra;
  const clipId = React.useId().replace(/[^a-zA-Z0-9]/g, "");
  const stableRandom = pos ? ((pos.x * 7 + pos.y * 13) % 40) / 10 : 0; // Stable 0-4s delay based on coordinates

  switch (effectiveType) {
    case "CONVEYOR": {
      // SINGLE C8 scaled to the whole tile: one square riveted
      // panel fills the tile edge to edge (no space above or
      // below), scrolling one full panel period (100 units) per
      // loop so it matches up with adjacent conveyor tiles. One
      // arrow per panel, tile-relative units, scales with zoom.
      const panelXs = [-100, 0, 100];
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
              <rect x="0" y="0" width="100" height="100" />
            </clipPath>
          </defs>
          <rect x="0" y="0" width="100" height="100" fill="#1c2742" />
          <g clipPath={`url(#belt-clip-${clipId})`}>
            <g
              className="conveyor-panels-scroll"
              style={{ animationDelay: `-${stableRandom * 0.55}s` }}
            >
              {panelXs.map((x) => (
                <g key={x} data-testid="conveyor-panel">
                  <rect x={x} y="0" width="100" height="100" fill="#26355c" stroke="#4a6196" strokeWidth="2" />
                  {[
                    [x + 10, 10],
                    [x + 90, 10],
                    [x + 10, 90],
                    [x + 90, 90],
                  ].map(([cx, cy]) => (
                    <circle key={`${cx}-${cy}`} cx={cx} cy={cy} r="3.4" fill="#9fc6ff" />
                  ))}
                  <path
                    data-testid="conveyor-arrow"
                    fill="#ffd34d"
                    d={`M${x + 50 - 13} ${50 - 14.3} L${x + 50 + 14.3} 50 L${x + 50 - 13} ${50 + 14.3} L${x + 50 - 3.9} 50 Z`}
                  />
                </g>
              ))}
            </g>
          </g>
          <path d="M0 3h100M0 97h100" fill="none" stroke="#38c8f0" strokeWidth="3" opacity="0.85" />
        </svg>
      );
    }
    case "COIN_SPAWNER": {
      // SP15S segmented: the rounded-square arc split into one
      // segment per reload turn (3-7), over
      // a faint track, sweeping clockwise from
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
      const noRespawn = interval !== undefined && interval > 7;
      const scheduleDescription = noRespawn
        ? hasCoin
          ? "Coin spawner with a coin ready to collect. No replacement coin is scheduled during this game."
          : "Coin spawner. No replacement coin is scheduled during this game."
        : waitingForClear
        ? "Waiting for this tile to clear. The spawn interval restarts after it becomes empty."
        : hasCoin
          ? "Coin spawner with a coin ready to collect."
          : turnsUntilSpawn !== undefined
            ? `Next coin spawns in ${countdown} at execution opening. A robot occupying this tile when the coin is due collects it automatically.`
            : "Coin spawner schedule unavailable.";
      const coinReady = Boolean(hasCoin) || turnsUntilSpawn === 0;
      const segmentCount = interval && interval > 0 ? Math.min(interval, 7) : 1;
      const filledSegments =
        coinReady || waitingForClear || turnsUntilSpawn === undefined
          ? segmentCount
          : Math.min(segmentCount, Math.max(0, segmentCount - turnsUntilSpawn));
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
            {/* Segmented progress: one segment per reload turn.
                Filled segments are turns already elapsed; the
                unfilled segments are exactly the turns left. */}
            <path d={squarePath} fill="none" stroke="#0f172a" strokeWidth="7" opacity="0.55" data-testid="spawner-progress-outline" />
            <g data-testid="spawner-progress" data-filled-segments={filledSegments} data-segment-count={segmentCount}>
              {Array.from({ length: segmentCount }, (_, i) => {
                const segmentLength = 100 / segmentCount;
                const gap = Math.min(3, segmentLength * 0.22);
                return (
                  <path
                    key={i}
                    data-testid="spawner-progress-segment"
                    data-filled={i < filledSegments}
                    d={squarePath}
                    fill="none"
                    strokeWidth="4.5"
                    strokeLinecap="butt"
                    pathLength={100}
                    strokeDasharray={`${Math.max(0, segmentLength - gap)} ${100 - Math.max(0, segmentLength - gap)}`}
                    strokeDashoffset={-i * segmentLength}
                    stroke={i < filledSegments ? "var(--spawner-filled, #ffffff)" : "#94a3b8"}
                    data-stroke={i < filledSegments ? "var(--spawner-filled, #ffffff)" : undefined}
                    opacity={i < filledSegments ? 1 : 0.35}
                  />
                );
              })}
            </g>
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
          className="hazard-anim-warp"
          style={{ color: warpPair?.color ?? "#6366f1" }}
          data-warp-pair={warpPair?.label}
          data-warp-symbol={warpPair?.symbol}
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
      // No stationary icon: a big drip sits just left of center
      // with a half-size drip just right of center, overlapping
      // it. Both rest at center, then the big drip falls off the
      // bottom of the tile with the little one following, wraps
      // around in from the top, and settles back at center.
      // With animations off / reduced motion both drips simply
      // rest static at center (see index.css).
      const dropPath =
        "M12 2.5c.8 3.4 5.6 7.2 5.6 11.4a5.6 5.6 0 1 1-11.2 0C6.4 9.7 11.2 5.9 12 2.5z";
      const drops = [
        { testId: "slick-drop-large", left: "44%", width: "52%", rest: "46.2%", exit: "215%", enter: "-115%", delay: "0s" },
        { testId: "slick-drop-small", left: "60%", width: "26%", rest: "142.3%", exit: "415%", enter: "-120%", delay: "0.4s" },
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
              fill="#000000"
              stroke="#ffffff"
              strokeWidth={1.6}
              strokeLinecap="round"
              strokeLinejoin="round"
              className="slick-drip absolute top-0"
              style={
                {
                  left: drop.left,
                  width: drop.width,
                  animationDelay: drop.delay,
                  "--slick-rest": drop.rest,
                  "--slick-exit": drop.exit,
                  "--slick-enter": drop.enter,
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
    case "CLASSIC_PIT":
      return (
        <span aria-hidden="true" className="block h-[78%] w-[78%] rounded-full bg-black ring-2 ring-slate-600" />
      );
    case "CLASSIC_EXPRESS":
      return (
        <span
          aria-hidden="true"
          className="flex h-full w-full items-center justify-center bg-blue-950/80 text-lg font-black text-sky-300"
          style={{ transform: `rotate(${(effectiveDir ?? 0) * 90}deg)` }}
        >
          {"\u21D1"}
        </span>
      );
    case "CLASSIC_GEAR_CW":
      return <RefreshCw size={size} className="text-amber-400" aria-hidden="true" />;
    case "CLASSIC_GEAR_CCW":
      return <RefreshCcw size={size} className="text-amber-400" aria-hidden="true" />;
    case "CLASSIC_PUSHER":
      return (
        <span
          aria-hidden="true"
          className="flex flex-col items-center justify-center text-orange-300"
          style={{ transform: `rotate(${(effectiveDir ?? 0) * 90}deg)` }}
        >
          <span className="text-base font-black leading-none">{"\u25B2"}</span>
          <span className="text-[9px] font-bold leading-none">
            {(details?.registers ?? []).join(" ")}
          </span>
        </span>
      );
    case "CLASSIC_LASER":
      return (
        <span
          aria-hidden="true"
          className="flex h-full w-full items-center justify-center bg-red-950/70 text-red-400"
          style={{ transform: `rotate(${(effectiveDir ?? 0) * 90}deg)` }}
        >
          <span className="text-lg font-black leading-none">{"\u25B2"}</span>
        </span>
      );
    case "CLASSIC_REPAIR":
      return (
        <span aria-hidden="true" className="text-lg font-black text-emerald-400">
          +
        </span>
      );
    case "CLASSIC_CHECKPOINT":
      return (
        <span
          aria-hidden="true"
          className="flex h-[72%] w-[72%] items-center justify-center rounded-full bg-yellow-400 font-orbitron text-sm font-black text-slate-950 ring-2 ring-yellow-200"
        >
          {details?.checkpoint ?? "?"}
        </span>
      );
    default:
      return null;
  }
};

export default HazardIcon;
