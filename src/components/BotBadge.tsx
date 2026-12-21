import React from "react";

/** Text BOT badge: bots are always clearly labeled, never color-only. */
const BotBadge: React.FC<{ name?: string }> = ({ name }) => (
  <span
    aria-label={name ? `${name}, bot player` : "Bot player"}
    className="text-[10px] bg-amber-900/40 text-amber-300 px-1.5 py-0.5 rounded border border-amber-500/40 font-black uppercase tracking-widest"
  >
    BOT
  </span>
);
export default BotBadge;
