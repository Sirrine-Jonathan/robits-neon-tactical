import React from "react";

/**
 * Two coins oscillating up and down past one another. The foreground coin
 * swaps at the extremes of the motion, when the coins are separated.
 * Stilled by prefers-reduced-motion and by the hazard-animations setting.
 */
const CoinIcon: React.FC<{ className?: string }> = ({ className = "" }) => (
  <span
    aria-hidden="true"
    data-testid="coin-icon"
    className={`hazard-anim-coin relative block h-full w-full text-yellow-400 ${className}`}
  >
    <span className="hazard-anim-coin-a absolute left-[6%] top-1/2 -mt-[31%] block h-[62%] w-[62%] rounded-full border-[3px] border-yellow-400 bg-yellow-400/25 shadow-[0_0_5px_rgba(250,204,21,0.5)]" />
    <span className="hazard-anim-coin-b absolute right-[6%] top-1/2 -mt-[31%] block h-[62%] w-[62%] rounded-full border-[3px] border-yellow-300 bg-yellow-300/25 shadow-[0_0_5px_rgba(250,204,21,0.5)]" />
  </span>
);

export default CoinIcon;
