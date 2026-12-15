import React from "react";

/**
 * Small profile image with an initial fallback. Decorative by
 * default because the username is always adjacent; pass `alt` when
 * the image itself is the content (e.g. the profile page).
 */
const UserAvatar: React.FC<{
  username: string;
  avatarUrl?: string | null;
  sizeClass?: string;
  alt?: string;
}> = ({ username, avatarUrl, sizeClass = "h-8 w-8", alt = "" }) => {
  if (avatarUrl) {
    return (
      <img
        src={avatarUrl}
        alt={alt}
        className={`${sizeClass} shrink-0 rounded-full border border-slate-700 object-cover`}
      />
    );
  }
  return (
    <span
      aria-hidden="true"
      className={`${sizeClass} shrink-0 rounded-full border border-slate-700 bg-slate-800 flex items-center justify-center text-xs font-black text-cyan-300`}
    >
      {username.charAt(0).toUpperCase()}
    </span>
  );
};

export default UserAvatar;
