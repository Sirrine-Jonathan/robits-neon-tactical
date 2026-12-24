import React from "react";
import ProfileLink from "./ProfileLink";
import UserAvatar from "./UserAvatar";
import PlayerTags from "./PlayerTags";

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
  /** Show the small HOST tag right after the name, same line. */
  isHost?: boolean;
  /** Show the small BOT tag right after the name, same line. */
  isBot?: boolean;
  className?: string;
  nameClassName?: string;
  /** Center avatar+name as one group (score cards). */
  centerContent?: boolean;
  /** Wrapper sizing/alignment for the robot avatar. */
  avatarWrapperClassName?: string;
  children?: React.ReactNode;
}> = ({ username, robotShape, patternPreset, patternScale, patternBg, patternFg, color, avatarSizeClass = "h-8 w-8", linkProfile = true, nameSuffix, isHost, isBot, className = "", nameClassName = "", centerContent = false, avatarWrapperClassName = "", children }) => {
  const hasChildren = React.Children.count(children) > 0;
  return (
  <div className={`flex w-full max-w-full items-start gap-2 min-w-0 ${centerContent ? "justify-center text-center" : ""} ${className}`}>
    <span className={`flex shrink-0 items-center justify-center ${avatarWrapperClassName}`}>
      <UserAvatar username={username} robotShape={robotShape} patternPreset={patternPreset} patternScale={patternScale} patternBg={patternBg} patternFg={patternFg} color={color} sizeClass={avatarSizeClass} />
    </span>
    <div className={`flex min-w-0 max-w-full flex-col ${centerContent ? "flex-[0_1_auto] items-center" : "flex-1"} ${hasChildren ? "" : "self-stretch justify-center"}`}>
      <span className={`flex min-h-[24px] w-full min-w-0 max-w-full flex-nowrap items-center gap-1 font-bold ${centerContent ? "justify-center" : ""} ${nameClassName}`}>
        <span className="min-w-0 truncate" title={username}>{linkProfile ? <ProfileLink username={username} /> : username}</span>
        <PlayerTags isHost={isHost} isBot={isBot} name={username} />
        {nameSuffix && <span className="shrink-0 whitespace-nowrap">{nameSuffix}</span>}
      </span>
      {children}
    </div>
  </div>
  );
};

export default PlayerCard;
