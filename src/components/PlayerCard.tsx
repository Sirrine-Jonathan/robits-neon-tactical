import React from "react";
import ProfileLink from "./ProfileLink";
import UserAvatar from "./UserAvatar";

/**
 * Reusable player card: row with align-items:start.
 * Column 1 is the avatar, always the player's robot (shape,
 * pattern, colors, scale; uploaded images show only on the
 * profile page). Column 2 is a flex column: name on top, then
 * {children} below it (score, locked status, actions, ...).
 * Children can use justify-between for a right-side element.
 */
const PlayerCard: React.FC<{
  username: string;
  robotShape?: string | null;
  patternPreset?: string | null;
  patternScale?: number | null;
  patternBg?: string | null;
  patternFg?: string | null;
  color?: string;
  avatarSizeClass?: string;
  linkProfile?: boolean;
  nameSuffix?: React.ReactNode;
  className?: string;
  nameClassName?: string;
  /** Center avatar+name as one group (score cards). */
  centerContent?: boolean;
  children?: React.ReactNode;
}> = ({ username, robotShape, patternPreset, patternScale, patternBg, patternFg, color, avatarSizeClass = "h-8 w-8", linkProfile = true, nameSuffix, className = "", nameClassName = "", centerContent = false, children }) => {
  const hasChildren = React.Children.count(children) > 0;
  return (
  <div className={`flex items-start gap-2 min-w-0 ${centerContent ? "justify-center" : ""} ${className}`}>
    <UserAvatar username={username} robotShape={robotShape} patternPreset={patternPreset} patternScale={patternScale} patternBg={patternBg} patternFg={patternFg} color={color} sizeClass={avatarSizeClass} />
    <div className={`flex min-w-0 ${centerContent ? "flex-none" : "flex-1"} flex-col ${hasChildren ? "" : "self-stretch justify-center"}`}>
      <span className={`flex min-h-[24px] items-center truncate font-bold ${nameClassName}`}>
        {linkProfile ? <ProfileLink username={username} /> : username}
        {nameSuffix}
      </span>
      {children}
    </div>
  </div>
  );
};

export default PlayerCard;
