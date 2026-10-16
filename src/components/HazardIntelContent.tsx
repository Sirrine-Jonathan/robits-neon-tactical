import React from "react";
import {
  BrickWall,
  Circle,
  Droplets,
  Magnet,
  MoveRight,
  RefreshCcw,
  RefreshCw,
  Shuffle,
  Triangle,
  Waypoints,
  Zap,
} from "lucide-react";
import { HazardType, TurnSequencingMode } from "../types";
import { HAZARD_INFO_GROUPS, getHazardInfo } from "../game/hazardInfo";
import HazardInfoItem from "./HazardInfoItem";

const icons: Partial<Record<HazardType, React.ReactNode>> = {
  COIN_SPAWNER: <Circle size={14} />,
  CONVEYOR: (
    <div className="flex flex-col items-center">
      <Triangle size={14} className="fill-current" />
      <Triangle size={14} className="fill-current -mt-1" />
    </div>
  ),
  SLICK: <Droplets size={14} className="fill-black stroke-white" />,
  WARP: <Waypoints size={14} />,
  SHOCK: <Zap size={14} />,
  INSTANT_ROTATOR_CW: <RefreshCw size={14} />,
  INSTANT_ROTATOR_CCW: <RefreshCcw size={14} />,
  MAGNET: <Magnet size={14} />,
  PUSHER: <MoveRight size={14} />,
  ROTATOR: <RefreshCw size={14} />,
  ROTATOR_CW: <RefreshCw size={14} />,
  ROTATOR_CCW: <RefreshCcw size={14} />,
  SCRAMBLER: <Shuffle size={14} />,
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
  PUSHER: "text-rose-400",
  ROTATOR: "text-fuchsia-400",
  ROTATOR_CW: "text-fuchsia-400",
  ROTATOR_CCW: "text-fuchsia-400",
  SCRAMBLER: "text-orange-400",
};

export const HazardIntelContent: React.FC<{
  turnSequencing?: TurnSequencingMode;
}> = ({ turnSequencing }) => (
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
);
