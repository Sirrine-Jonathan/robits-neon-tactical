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
import HazardInfoItem from "./HazardInfoItem"; // Import the new component

export const HazardIntelContent: React.FC = () => {
  return (
    <div className="space-y-4 pb-4">
      {/* Static Elements */}
      <section className="space-y-2">
        <h4 className="text-sm font-black text-slate-200 uppercase tracking-widest border-b border-slate-800 pb-1">
          Static Elements
        </h4>
        <div className="space-y-3">
          <HazardInfoItem
            icon={<BrickWall size={14} />}
            iconTextColor="text-slate-300"
            title="Reinforced Wall"
            description="Impenetrable structure. Completely blocks all robot movement."
          />
          <HazardInfoItem
            icon={<Circle size={14} />}
            iconBorderColor="border-yellow-900/30"
            iconTextColor="text-yellow-600"
            title="Credit Spawner"
            description="System node that generates a coin every few turns. If a robot is on the spawner when a coin is generated, it is collected automatically. The spawner's countdown will pause until the collecting robot moves off the tile."
          />
        </div>
      </section>

      {/* Instant Hazards */}
      <section className="space-y-2">
        <h4 className="text-sm font-black text-cyan-400 uppercase tracking-widest border-b border-slate-800 pb-1">
          Instant Hazards
        </h4>
        <div className="space-y-3">
          <HazardInfoItem
            icon={
              <div className="flex flex-col items-center">
                <Triangle size={14} className="fill-current" />
                <Triangle size={14} className="fill-current -mt-1" />
              </div>
            }
            iconBorderColor="border-emerald-500/30"
            iconTextColor="text-emerald-400"
            title="Standard Conveyor"
            description="Displaces the robot 1 tile immediately upon contact."
          />
          <HazardInfoItem
            icon={
              <div className="flex flex-col items-center">
                <Triangle size={14} className="fill-current" />
                <Triangle size={14} className="fill-current" />
                <Triangle size={14} className="fill-current" />
              </div>
            }
            iconBorderColor="border-cyan-500/30"
            iconTextColor="text-cyan-400"
            title="Express Conveyor"
            description="Displaces 2 tiles. Combines velocity with same-direction belts for up to a 3-tile slide."
          />
          <HazardInfoItem
            icon={<Droplets size={14} />}
            iconBorderColor="border-blue-500/30"
            iconTextColor="text-blue-400"
            title="Oil Slick"
            description="Robots maintain their momentum, sliding 1 extra tile in their facing direction."
          />
          <HazardInfoItem
            icon={<Waypoints size={14} />}
            iconBorderColor="border-indigo-500/30"
            iconTextColor="text-indigo-400"
            title="Warp Node"
            description="Instantly teleports the robot to a connected Warp tile on the map."
          />
          <HazardInfoItem
            icon={<Zap size={14} />}
            iconBorderColor="border-yellow-500/30"
            iconTextColor="text-yellow-400"
            title="System Shock"
            description="Fries circuits, forcing the robot to skip its very next command."
          />
          <HazardInfoItem
            icon={<Magnet size={14} />}
            iconBorderColor="border-purple-500/30"
            iconTextColor="text-purple-400"
            title="Magnet"
            description="Activates after each robot's full move sequence. Pulls all adjacent robots (including diagonals) onto the magnet tile."
          />
        </div>
      </section>

      {/* End-of-Turn Hazards */}
      <section className="space-y-2">
        <h4 className="text-sm font-black text-fuchsia-400 uppercase tracking-widest border-b border-slate-800 pb-1">
          End-of-Turn Rules
        </h4>
        <div className="space-y-3">
          <HazardInfoItem
            icon={<MoveRight size={14} />}
            iconBorderColor="border-rose-500/30"
            iconTextColor="text-rose-400"
            title="1. Pusher"
            description="Shoves the robot 1 tile in the indicated direction."
          />
          <HazardInfoItem
            icon={<RefreshCw size={14} />}
            iconBorderColor="border-fuchsia-500/30"
            iconTextColor="text-fuchsia-400"
            title="2. Rotator"
            description="Re-orients the robot 90 degrees Clockwise or Counter-Clockwise."
          />
          <HazardInfoItem
            icon={<Shuffle size={14} />}
            iconBorderColor="border-orange-500/30"
            iconTextColor="text-orange-400"
            title="3. Scrambler"
            description="Randomizes the robot's facing direction."
          />
        </div>
      </section>
    </div>
  );
};

