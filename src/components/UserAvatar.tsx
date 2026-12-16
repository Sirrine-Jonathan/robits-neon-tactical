import React from "react";
import RobotPiece from "../profile/RobotPiece";
import { getBotProfile } from "../game/bots";
import { getColorHex } from "../game/utils";

/**
 * Avatar is always the player's robot (chosen shape/colors/
 * pattern/scale, no circle, no initial). Uploaded profile
 * images show only on the profile page, never as an avatar.
 * Decorative by default because the name is adjacent.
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
  void avatarUrl; void alt; // uploaded image: profile page only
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
      className={`${sizeClass} self-start shrink-0`}
    />
  );
};

export default UserAvatar;
