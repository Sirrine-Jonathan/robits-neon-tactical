import React from "react";

/**
 * K2: a single coin, exactly the in-game coin (filled gold disc,
 * darker rim, embossed inner ring, shine, no number), slowly
 * rotating with a shadow beneath it that narrows and lightens as
 * the coin turns edge-on. On a coin spawner the coin is centered
 * and motionless (`still`), so the spawner countdown stays the
 * readable signal. Stilled by prefers-reduced-motion and by the
 * hazard-animations setting.
 */
const CoinIcon: React.FC<{ className?: string; still?: boolean }> = ({
  className = "",
  still = false,
}) => (
  <span
    aria-hidden="true"
    data-testid="coin-icon"
    data-still={still || undefined}
    className={`hazard-anim-coin relative block h-full w-full ${className}`}
  >
    {!still && (
      <span
        data-testid="coin-shadow"
        className="hazard-anim-coin-shadow absolute bottom-[4%] left-1/2 block h-[12%] w-[72%] rounded-[50%] bg-black/45 blur-[2px]"
      />
    )}
    <span
      className={`absolute left-1/2 top-1/2 block h-[84%] w-[84%] ${
        still ? "-translate-x-1/2 -translate-y-1/2" : "hazard-anim-coin-spin"
      }`}
    >
      <svg
        viewBox="0 0 24 24"
        className="block h-full w-full drop-shadow-[0_0_4px_rgba(250,204,21,0.55)]"
        aria-hidden="true"
      >
        <circle cx="12" cy="12" r="10" fill="#facc15" stroke="#8a5a00" strokeWidth="1.4" />
        <circle
          cx="12"
          cy="12"
          r="8.4"
          fill="none"
          stroke="#c98a12"
          strokeWidth="1"
          strokeDasharray="1.4 1.7"
          opacity="0.85"
        />
        <circle cx="12" cy="12" r="6.3" fill="#ffdf6b" fillOpacity="0.5" stroke="#fff0b3" strokeWidth="1" />
        <ellipse
          cx="8.6"
          cy="7.6"
          rx="3"
          ry="1.5"
          fill="#fff"
          opacity="0.6"
          transform="rotate(-28 8.6 7.6)"
        />
      </svg>
    </span>
  </span>
);

export default CoinIcon;
