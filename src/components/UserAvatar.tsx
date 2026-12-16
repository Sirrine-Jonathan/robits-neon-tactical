import React from "react";
import RobotPiece from "../profile/RobotPiece";
import { getBotProfile } from "../game/bots";
import { getColorHex } from "../game/utils";
import { getLocalPresetPattern, getLocalRobotShape, getLocalPatternStyle } from "../profile/presetStorage";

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
  // Current user's saved config lives device-local until/unless the
  // server copy is passed in; fall back to it so every player card
  // shows their actual robot. Keys are per-username, so this only
  // ever matches the signed-in user's own picks on this device.
  const localStyle = getLocalPatternStyle(username);
  return (
    <RobotPiece
      source={{
        robotShape: robotShape ?? bot?.robotShape ?? getLocalRobotShape(username),
        patternPreset: patternPreset ?? bot?.patternPreset ?? getLocalPresetPattern(username),
        patternScale: patternScale ?? bot?.patternScale ?? localStyle.patternScale,
        patternBg: patternBg ?? bot?.patternBg ?? localStyle.patternBg,
        patternFg: patternFg ?? bot?.patternFg ?? localStyle.patternFg,
      }}
      color={color ? getColorHex(color) : bot ? getColorHex(bot.color) : undefined}
      className={`${sizeClass} self-start shrink-0`}
    />
  );
};

export default UserAvatar;
