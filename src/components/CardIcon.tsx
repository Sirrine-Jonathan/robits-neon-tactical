import { ArrowDown, Bomb, CircleDot, Crosshair, ChevronsUp, ChevronsUp as TripleUp, Magnet, Shield, Sparkles, Zap } from "lucide-react";

/** Card icons. Sidestep: perpendicular arrow with a line behind it
 * (the facing axis it leaves). U-Turn: arrow up, turning left 180
 * degrees to point back down. */
export function CardIcon({ type, size = 20 }: { type: string; size?: number }) {
  if (type === "CARD_DOUBLE_FORWARD") return <ChevronsUp size={size} aria-hidden="true" data-card-icon={type} />;
  if (type === "CARD_FORWARD_3") return (
    <span className="relative inline-flex" data-card-icon={type} aria-hidden="true">
      <TripleUp size={size} />
      <span className="absolute -right-1 -top-1 text-[8px] font-black leading-none">3</span>
    </span>
  );
  if (type === "CARD_MAGNET_PULL") return <Magnet size={size} aria-hidden="true" data-card-icon={type} />;
  if (type.startsWith("CARD_WARP_")) return <Sparkles size={size} aria-hidden="true" data-card-icon={type} />;
  if (type === "CARD_BACKSTEP" || type === "CARD_BACKWARD") return <ArrowDown size={size} aria-hidden="true" data-card-icon={type} />;
  if (type === "CARD_SHOOT") return <Crosshair size={size} aria-hidden="true" data-card-icon={type} />;
  if (type === "CARD_SHIELD") return <Shield size={size} aria-hidden="true" data-card-icon={type} />;
  if (type === "CARD_BLAST") return <Bomb size={size} aria-hidden="true" data-card-icon={type} />;
  if (type === "CARD_MINE") return <CircleDot size={size} aria-hidden="true" data-card-icon={type} />;
  if (type === "CARD_LASER") return <Zap size={size} aria-hidden="true" data-card-icon={type} />;
  const common = {
    width: size, height: size, viewBox: "0 0 24 24", fill: "none",
    stroke: "currentColor", strokeWidth: 2.2, strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const, "aria-hidden": true,
    "data-card-icon": type,
  };
  if (type === "CARD_SIDESTEP_LEFT") return (
    <svg {...common}><path d="M17 3v18" /><path d="M17 12H5" /><path d="m9 7-5 5 5 5" /></svg>
  );
  if (type === "CARD_SIDESTEP_RIGHT") return (
    <svg {...common}><path d="M7 3v18" /><path d="M7 12h12" /><path d="m15 7 5 5-5 5" /></svg>
  );
  if (type === "CARD_U_TURN") return (
    <svg {...common}><path d="M16 21V9a5 5 0 0 0-10 0v8" /><path d="m2 13 4 4 4-4" /></svg>
  );
  return null;
}
