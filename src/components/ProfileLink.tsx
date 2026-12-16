import React from "react";
import { Link } from "react-router-dom";
import { isBotName } from "../game/bots";

/** Link to a player's profile page (/profile/:username). */
export default function ProfileLink({
  username,
  className = "",
  children,
}: {
  username: string;
  className?: string;
  children?: React.ReactNode;
}) {
  return (
    <Link
      to={isBotName(username) ? `/bots/${encodeURIComponent(username.toUpperCase())}` : `/profile/${encodeURIComponent(username)}`}
      aria-label={`View ${username}'s profile`}
      className={`inline-flex items-center min-h-[24px] py-0.5 underline decoration-dotted underline-offset-2 hover:text-cyan-300 focus-visible:outline focus-visible:outline-2 focus-visible:outline-cyan-400 rounded-sm ${className}`}
    >
      {children ?? username}
    </Link>
  );
}
