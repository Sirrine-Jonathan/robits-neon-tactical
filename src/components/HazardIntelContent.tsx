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

export const HazardIntelContent: React.FC = () => {
  return (
    <div className="space-y-4 pb-4">
      {/* Static Elements */}
      <section className="space-y-2">
        <h4 className="text-[10px] font-black text-slate-400 uppercase tracking-widest border-b border-slate-800 pb-1">
          Static Elements
        </h4>
        <div className="space-y-3">
          <div className="flex gap-3">
            <div className="flex-shrink-0 w-8 h-8 bg-slate-950 rounded border border-slate-700 flex items-center justify-center text-slate-500">
              <BrickWall size={14} />
            </div>
            <div>
              <p className="text-[10px] font-bold text-slate-200 uppercase">Reinforced Wall</p>
              <p className="text-[9px] text-slate-500 leading-tight">Impenetrable structure. Completely blocks all robot movement.</p>
            </div>
          </div>
          <div className="flex gap-3">
            <div className="flex-shrink-0 w-8 h-8 bg-slate-950 rounded border border-yellow-900/30 flex items-center justify-center text-yellow-600">
              <Circle size={14} />
            </div>
            <div>
              <p className="text-[10px] font-bold text-slate-200 uppercase">Credit Spawner</p>
              <p className="text-[9px] text-slate-500 leading-tight">System node that generates a collectible coin every few turns.</p>
            </div>
          </div>
        </div>
      </section>

      {/* Instant Hazards */}
      <section className="space-y-2">
        <h4 className="text-[10px] font-black text-cyan-400 uppercase tracking-widest border-b border-slate-800 pb-1">
          Instant Hazards
        </h4>
        <div className="space-y-3">
          <div className="flex gap-3">
            <div className="flex-shrink-0 w-8 h-8 bg-slate-950 rounded border border-emerald-500/30 flex items-center justify-center text-emerald-400">
              <div className="flex flex-col items-center">
                <Triangle size={10} className="fill-current" />
                <Triangle size={10} className="fill-current -mt-1" />
              </div>
            </div>
            <div>
              <p className="text-[10px] font-bold text-slate-200 uppercase">Standard Conveyor</p>
              <p className="text-[9px] text-slate-500 leading-tight">Displaces the robot 1 tile immediately upon contact.</p>
            </div>
          </div>
          <div className="flex gap-3">
            <div className="flex-shrink-0 w-8 h-8 bg-slate-950 rounded border border-cyan-500/30 flex items-center justify-center text-cyan-400">
              <div className="flex flex-col items-center">
                <Triangle size={8} className="fill-current" />
                <Triangle size={8} className="fill-current" />
                <Triangle size={8} className="fill-current" />
              </div>
            </div>
            <div>
              <p className="text-[10px] font-bold text-slate-200 uppercase">Express Conveyor</p>
              <p className="text-[9px] text-slate-500 leading-tight">Displaces 2 tiles. Combines velocity with same-direction belts for up to a 3-tile slide.</p>
            </div>
          </div>
          <div className="flex gap-3">
            <div className="flex-shrink-0 w-8 h-8 bg-slate-950 rounded border border-blue-500/30 flex items-center justify-center text-blue-400">
              <Droplets size={14} />
            </div>
            <div>
              <p className="text-[10px] font-bold text-slate-200 uppercase">Oil Slick</p>
              <p className="text-[9px] text-slate-500 leading-tight">Robots maintain their momentum, sliding 1 extra tile in their facing direction.</p>
            </div>
          </div>
          <div className="flex gap-3">
            <div className="flex-shrink-0 w-8 h-8 bg-slate-950 rounded border border-indigo-500/30 flex items-center justify-center text-indigo-400">
              <Waypoints size={14} />
            </div>
            <div>
              <p className="text-[10px] font-bold text-slate-200 uppercase">Warp Node</p>
              <p className="text-[9px] text-slate-500 leading-tight">Instantly teleports the robot to a connected Warp tile on the map.</p>
            </div>
          </div>
          <div className="flex gap-3">
            <div className="flex-shrink-0 w-8 h-8 bg-slate-950 rounded border border-yellow-500/30 flex items-center justify-center text-yellow-400">
              <Zap size={14} />
            </div>
            <div>
              <p className="text-[10px] font-bold text-slate-200 uppercase">System Shock</p>
              <p className="text-[9px] text-slate-500 leading-tight">Fries circuits, forcing the robot to skip its very next command.</p>
            </div>
          </div>
        </div>
      </section>

      {/* End-of-Turn Hazards */}
      <section className="space-y-2">
        <h4 className="text-[10px] font-black text-fuchsia-400 uppercase tracking-widest border-b border-slate-800 pb-1">
          End-of-Turn Rules
        </h4>
        <div className="space-y-3">
          <div className="flex gap-3">
            <div className="flex-shrink-0 w-8 h-8 bg-slate-950 rounded border border-rose-500/30 flex items-center justify-center text-rose-400">
              <MoveRight size={14} />
            </div>
            <div>
              <p className="text-[10px] font-bold text-slate-200 uppercase">1. Pusher</p>
              <p className="text-[9px] text-slate-500 leading-tight">Shoves the robot 1 tile in the indicated direction.</p>
            </div>
          </div>
          <div className="flex gap-3">
            <div className="flex-shrink-0 w-8 h-8 bg-slate-950 rounded border border-fuchsia-500/30 flex items-center justify-center text-fuchsia-400">
              <RefreshCw size={14} />
            </div>
            <div>
              <p className="text-[10px] font-bold text-slate-200 uppercase">2. Rotator</p>
              <p className="text-[9px] text-slate-500 leading-tight">Re-orients the robot 90 degrees Clockwise or Counter-Clockwise.</p>
            </div>
          </div>
          <div className="flex gap-3">
            <div className="flex-shrink-0 w-8 h-8 bg-slate-950 rounded border border-orange-500/30 flex items-center justify-center text-orange-400">
              <Shuffle size={14} />
            </div>
            <div>
              <p className="text-[10px] font-bold text-slate-200 uppercase">3. Scrambler</p>
              <p className="text-[9px] text-slate-500 leading-tight">Randomizes the robot's facing direction.</p>
            </div>
          </div>
          <div className="flex gap-3">
            <div className="flex-shrink-0 w-8 h-8 bg-slate-950 rounded border border-purple-500/30 flex items-center justify-center text-purple-400">
              <Magnet size={14} />
            </div>
            <div>
              <p className="text-[10px] font-bold text-slate-200 uppercase">4. Magnet</p>
              <p className="text-[9px] text-slate-500 leading-tight">Pulls all adjacent robots (including diagonals) onto the magnet tile.</p>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
};