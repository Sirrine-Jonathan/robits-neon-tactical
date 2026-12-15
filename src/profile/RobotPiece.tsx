import React from "react";
import {
  resolveRobotBackground,
  robotBackgroundStyle,
  type RobotBackgroundSource,
} from "./patterns";
import { getShipShape } from "./shapes";

/**
 * A robot piece in its ship shape with a thin solid white border
 * (white wrapper clipped to the same shape, pattern inset by 2px),
 * replacing the old background glow. Used on the board, in the
 * score bar, and in the profile pattern/shape picker so every
 * preview matches the game.
 */
export const RobotPiece: React.FC<{
  source: RobotBackgroundSource & { robotShape?: string | null };
  /** Fallback fill (player color) when no pattern/avatar. */
  color?: string;
  /** Initial/symbol shown only in the initials fallback. */
  symbol?: string;
  symbolClassName?: string;
  className?: string;
  style?: React.CSSProperties;
  testId?: string;
}> = ({ source, color, symbol, symbolClassName, className, style, testId }) => {
  const shape = getShipShape(source.robotShape);
  const background = resolveRobotBackground(source);
  return (
    <span
      data-testid={testId}
      aria-hidden="true"
      className={`inline-flex shrink-0 ${className ?? ""}`}
      style={{
        backgroundColor: "#ffffff",
        clipPath: shape.clipPath,
        borderRadius: shape.borderRadius,
        padding: 2,
        ...style,
      }}
    >
      <span
        className="flex h-full w-full items-center justify-center"
        style={{
          backgroundColor: color ?? "#06b6d4",
          ...robotBackgroundStyle(source),
          clipPath: shape.clipPath,
          borderRadius: shape.borderRadius,
        }}
      >
        {background.kind === "initials" && symbol ? (
          <span className={symbolClassName ?? "font-orbitron font-black text-slate-950"}>
            {symbol}
          </span>
        ) : null}
      </span>
    </span>
  );
};

export default RobotPiece;
