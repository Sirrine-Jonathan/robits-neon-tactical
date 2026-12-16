import React from "react";
import RobotPiece from "../profile/RobotPiece";
import { getBotProfile } from "../game/bots";
import { getColorHex } from "../game/utils";

/**
 * List avatar, vertically centered left of a name: the uploaded
 * profile image in a circle when present, otherwise the robot
 * itself (chosen shape/colors/pattern/scale, no circle, no
 * initial). Decorative by default because the name is adjacent.
 */
const UserAvatar: React.FC<{
  username: string;
  avatarUrl?: string | null;
  robotShape?: string | null;
  patternPreset?: string | null;
  patternScale?: number | null;
  patternBg?: string | null;
  patternFg?: string | null;
  color?: string;
  sizeClass?: string;
  alt?: string;
}> = ({ username, avatarUrl, robotShape, patternPreset, patternScale, patternBg, patternFg, color, sizeClass = "h-8 w-8", alt = "" }) => {
  if (avatarUrl) {
    return (
      <img
        src={avatarUrl}
        alt={alt}
        className={`${sizeClass} shrink-0 self-center rounded-full border border-slate-700 object-cover`}
      />
    );
  }
  const bot = getBotProfile(username);
  return (
    <RobotPiece
      source={{
        robotShape: robotShape ?? bot?.robotShape,
        patternPreset: patternPreset ?? bot?.patternPreset,
        patternScale: patternScale ?? bot?.patternScale,
        patternBg: patternBg ?? bot?.patternBg,
        patternFg: patternFg ?? bot?.patternFg,
      }}
      color={color ? getColorHex(color) : bot ? getColorHex(bot.color) : undefined}
      className={`${sizeClass} self-center`}
    />
  );
};

export default UserAvatar;
