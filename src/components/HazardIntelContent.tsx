import React from "react";
import { BrickWall, Circle, Triangle } from "lucide-react";
import HazardIcon from "./HazardIcon";
import { HazardType, TurnSequencingMode } from "../types";
import { HAZARD_INFO_GROUPS, getHazardInfo } from "../game/hazardInfo";
import HazardInfoItem from "./HazardInfoItem";
import { SPECIAL_MOVE_OPTIONS, normalizeSpecialMoves } from "../game/specials";
import { CARD_OPTIONS, normalizeCardHandSize, normalizeEnabledCards } from "../game/cards";
import { Crosshair, Shield, Bomb, Zap as ZapIcon, Radiation } from "lucide-react";
import { CardIcon } from "./CardIcon";

const cardIcons: Record<string, React.ReactNode> = Object.fromEntries(["CARD_DOUBLE_FORWARD","CARD_U_TURN","CARD_SIDESTEP_LEFT","CARD_SIDESTEP_RIGHT","CARD_FORWARD_3","CARD_MAGNET_PULL","CARD_WARP_ALPHA","CARD_WARP_BETA","CARD_WARP_GAMMA"].map((t) => [t, <CardIcon key={t} type={t} size={14} />]));

// Same animated icons as the board and hazard picker.
const icons: Partial<Record<HazardType, React.ReactNode>> = {
  COIN_SPAWNER: (
    <span className="relative block h-[18px] w-[18px]">
      <HazardIcon type="COIN_SPAWNER" size={18} />
    </span>
  ),
  CONVEYOR: (
    <div className="flex flex-col items-center">
      <Triangle size={14} className="fill-current" />
      <Triangle size={14} className="fill-current -mt-1" />
    </div>
  ),
  SLICK: <HazardIcon type="SLICK" size={16} />,
  WARP: <HazardIcon type="WARP" size={16} />,
  SHOCK: <HazardIcon type="SHOCK" size={16} />,
  INSTANT_ROTATOR_CW: <HazardIcon type="INSTANT_ROTATOR_CW" size={16} />,
  INSTANT_ROTATOR_CCW: <HazardIcon type="INSTANT_ROTATOR_CCW" size={16} />,
  MAGNET: <HazardIcon type="MAGNET" size={16} />,
};

const colors: Partial<Record<HazardType, string>> = {
  COIN_SPAWNER: "text-yellow-500",
  CONVEYOR: "text-emerald-400",
  SLICK: "text-white",
  WARP: "text-indigo-400",
  SHOCK: "text-yellow-400",
  INSTANT_ROTATOR_CW: "text-cyan-400",
  INSTANT_ROTATOR_CCW: "text-cyan-400",
  MAGNET: "text-purple-400",
};

const specialIcons: Record<string, React.ReactNode> = {
  SHOOT: <Crosshair size={14} />, SHIELD: <Shield size={14} />, MINE: <Bomb size={14} />,
  LASER: <ZapIcon size={14} />, BLAST: <Radiation size={14} />,
};

export const HazardIntelContent: React.FC<{
  turnSequencing?: TurnSequencingMode;
  specialMoves?: unknown;
  cardHandSize?: unknown;
  enabledCards?: unknown;
}> = ({ turnSequencing, specialMoves, cardHandSize, enabledCards }) => (
  <>
  <section className="space-y-2 pb-4">
    <h4 className="text-sm font-black text-fuchsia-400 uppercase tracking-widest border-b border-slate-800 pb-1">Special Moves</h4>
    {normalizeSpecialMoves(specialMoves).length === 0 ? (
      <p className="text-xs text-slate-400">No special moves in this game.</p>
    ) : (
      <div className="space-y-3">
        {SPECIAL_MOVE_OPTIONS.filter((o) => normalizeSpecialMoves(specialMoves).includes(o.id)).map((o) => (
          <HazardInfoItem key={o.id} icon={specialIcons[o.id]} iconTextColor="text-fuchsia-400" title={o.label} description={o.desc} />
        ))}
      </div>
    )}
  </section>
  <section className="space-y-2 pb-4">
    <h4 className="text-sm font-black text-amber-400 uppercase tracking-widest border-b border-slate-800 pb-1">Cards</h4>
    {normalizeCardHandSize(cardHandSize) === 0 ? (
      <p className="text-xs text-slate-400">Cards are off in this game.</p>
    ) : (
      <>
        <p className="text-xs text-slate-400">
          {normalizeEnabledCards(enabledCards).length === 0
            ? "No card types are enabled in this game."
            : `Everyone has a card hand of ${normalizeCardHandSize(cardHandSize)} cards. Play any number of cards, each taking one of your register slots, and/or trash one. Hands refill after each turn. You see only how many cards others hold, never which ones; a played card is revealed as it executes, a trashed card stays private.`}
        </p>
        <div className="space-y-3">
          {CARD_OPTIONS.filter((o) => normalizeEnabledCards(enabledCards).includes(o.id as any)).map((o) => (
            <HazardInfoItem key={o.id} icon={cardIcons[o.id]} iconTextColor="text-amber-400" title={o.label} description={o.desc} />
          ))}
        </div>
      </>
    )}
  </section>
  <div className="space-y-4 pb-4">
    <section className="space-y-2">
      <h4 className="text-sm font-black text-slate-400 uppercase tracking-widest border-b border-slate-800 pb-1">
        Static Elements
      </h4>
      <HazardInfoItem
        icon={<BrickWall size={14} />}
        iconTextColor="text-slate-500"
        title="Reinforced Wall"
        description="Impenetrable structure. Completely blocks all robot movement."
      />
    </section>
    {HAZARD_INFO_GROUPS.map((group) => (
      <section className="space-y-2" key={group.id}>
        <h4 className="text-sm font-black text-cyan-400 uppercase tracking-widest border-b border-slate-800 pb-1">
          {group.title}
        </h4>
        <div className="space-y-3">
          {group.items.map((type) => {
            const info = getHazardInfo(type, turnSequencing);
            return (
              <HazardInfoItem
                key={type}
                icon={icons[type] || <Circle size={14} />}
                iconTextColor={colors[type]}
                title={info.title}
                description={`${info.timing}: ${info.description}`}
              />
            );
          })}
        </div>
      </section>
    ))}
  </div>
  </>
);
