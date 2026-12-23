import React from "react";
import RobotPiece from "../profile/RobotPiece";
import { getBotProfile } from "../game/bots";
import { getColorHex } from "../game/utils";
import { getLocalPresetPattern, getLocalRobotShape, getLocalPatternStyle } from "../profile/presetStorage";
import { useAuthOptional } from "../contexts/AuthContext";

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
  const auth = useAuthOptional();
  const user = auth?.user ?? null;
  const isAuthenticated = !!auth?.isAuthenticated;
  // Appearance source of truth: server-passed values first. For
  // your own card signed in, the DB copy from auth-sync is next
  // (never a stale device copy). Signed out, the device copy is
  // the only copy. Another operator's card never reads local
  // storage.
  const isSelf = isAuthenticated && user?.username.toLowerCase() === username.toLowerCase();
  const dbSelf = isSelf && user.appearanceAvailable !== false ? user : null;
  const useLocal = !isAuthenticated || (isSelf && user?.appearanceAvailable === false);
  const localStyle = useLocal ? getLocalPatternStyle(isSelf ? username : null) : null;
  return (
    <RobotPiece
      source={{
        robotShape: robotShape ?? bot?.robotShape ?? dbSelf?.robotShape ?? (useLocal ? getLocalRobotShape(isSelf ? username : null) : null),
        patternPreset: patternPreset ?? bot?.patternPreset ?? dbSelf?.patternPreset ?? (useLocal ? getLocalPresetPattern(isSelf ? username : null) : null),
        patternScale: patternScale ?? bot?.patternScale ?? dbSelf?.patternScale ?? localStyle?.patternScale,
        patternBg: patternBg ?? bot?.patternBg ?? dbSelf?.patternBg ?? localStyle?.patternBg,
        patternFg: patternFg ?? bot?.patternFg ?? dbSelf?.patternFg ?? localStyle?.patternFg,
      }}
      color={color ? getColorHex(color) : bot ? getColorHex(bot.color) : undefined}
      className={`${sizeClass} self-start shrink-0`}
    />
  );
};

export default UserAvatar;
