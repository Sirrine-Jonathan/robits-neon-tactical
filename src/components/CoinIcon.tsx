import React from "react";

/**
 * Two gold coins oscillating up and down past one another. The
 * foreground coin swaps at the extremes of the motion, when the
 * coins are separated. Each coin is a filled gold disc with a
 * darker rim, an embossed inner ring, and a shine, so it reads as
 * a coin at tile size. Stilled by prefers-reduced-motion and by
 * the hazard-animations setting.
 */
const Coin: React.FC<{ className: string }> = ({ className }) => (
  <span className={`absolute top-1/2 -mt-[31%] block h-[62%] w-[62%] ${className}`}>
    <svg viewBox="0 0 24 24" className="block h-full w-full drop-shadow-[0_0_4px_rgba(250,204,21,0.55)]" aria-hidden="true">
      <circle cx="12" cy="12" r="10" fill="#facc15" stroke="#a16207" strokeWidth="1.6" />
      <circle cx="12" cy="12" r="6.4" fill="#fde047" stroke="#ca8a04" strokeWidth="1.3" />
      <path
        d="M7.2 8.6a6.4 6.4 0 0 1 3.4-2.7"
        fill="none"
        stroke="#fef9c3"
        strokeWidth="1.8"
        strokeLinecap="round"
      />
    </svg>
  </span>
);

const CoinIcon: React.FC<{ className?: string }> = ({ className = "" }) => (
  <span
    aria-hidden="true"
    data-testid="coin-icon"
    className={`hazard-anim-coin relative block h-full w-full ${className}`}
  >
    <Coin className="hazard-anim-coin-a left-[6%]" />
    <Coin className="hazard-anim-coin-b right-[6%]" />
  </span>
);

export default CoinIcon;
