import React from "react";

/**
 * Small HOST / BOT tags that sit immediately after a player's name on the
 * same line. One shared style; colors differ per tag and come from the
 * --tag-host-* / --tag-bot-* theme tokens in index.css, so each of the six
 * palette themes gets appropriate, contrast-checked colors. The text label
 * is always present, so meaning is never color-only.
 */
export const PlayerTag: React.FC<{ kind: "host" | "bot"; name?: string }> = ({ kind, name }) => (
  <span
    data-player-tag={kind}
    aria-label={name ? `${name}, ${kind === "host" ? "host" : "bot player"}` : kind === "host" ? "Host" : "Bot player"}
    className="inline-flex shrink-0 items-center whitespace-nowrap rounded border px-1 py-px text-[9px] font-black uppercase leading-tight tracking-wider"
    style={{
      color: `var(--tag-${kind}-fg)`,
      backgroundColor: `var(--tag-${kind}-bg)`,
      borderColor: `var(--tag-${kind}-border)`,
    }}
  >
    {kind === "host" ? "HOST" : "BOT"}
  </span>
);

/** HOST then BOT, both on the name line; a bot host shows both tags. */
const PlayerTags: React.FC<{ isHost?: boolean; isBot?: boolean; name?: string }> = ({ isHost, isBot, name }) => (
  <>
    {isHost && <PlayerTag kind="host" name={name} />}
    {isBot && <PlayerTag kind="bot" name={name} />}
  </>
);

export default PlayerTags;
