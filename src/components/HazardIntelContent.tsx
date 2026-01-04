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

export const HazardIntelContent: React.FC = () => (
  <div className="text-xs space-y-3 text-slate-400">
    <p className="text-white font-bold mb-1">STATIC ELEMENTS</p>
    <ul className="space-y-2">
      <li className="flex gap-2 items-center">
        <BrickWall size={14} className="text-slate-600 flex-shrink-0" />
        <span>
          <strong>WALL:</strong> Blocks movement.
        </span>
      </li>
      <li className="flex gap-2 items-center">
        <Circle size={14} className="text-yellow-600 flex-shrink-0" />
        <span>
          <strong>SPAWNER:</strong> Spawns coin every N turns.
        </span>
      </li>
    </ul>

    <p className="text-white font-bold mb-1">INSTANT HAZARDS</p>
    <ul className="space-y-2">
      <li className="flex gap-2 items-center">
        <div className="flex text-emerald-400 flex-shrink-0">
          <Triangle size={10} fill="currentColor" />
          <Triangle size={10} fill="currentColor" className="-ml-1" />
        </div>
        <span>
          <strong>CONVEYOR:</strong> Moves when occupied.
        </span>
      </li>
      <li className="flex gap-2 items-center">
        <Waypoints size={14} className="text-indigo-500 flex-shrink-0" />
        <span>
          <strong>WARP:</strong> Teleports when occupied.
        </span>
      </li>
      <li className="flex gap-2 items-center">
        <Droplets size={14} className="text-blue-400 flex-shrink-0" />
        <span>
          <strong>OIL SLICK:</strong> Causes robot to slide on contact.
        </span>
      </li>
      <li className="flex gap-2 items-center">
        <Zap size={14} className="text-yellow-300 flex-shrink-0" />
        <span>
          <strong>SHOCK:</strong> Removes next command from queue.
        </span>
      </li>
    </ul>

    <p className="text-white font-bold mb-1 mt-3">
      END-OF-TURN HAZARDS (Execution Order)
    </p>
    <ul className="space-y-2">
      <li className="flex gap-2 items-center">
        <MoveRight size={14} className="text-rose-500 flex-shrink-0" />
        <span>
          <strong>1. PUSHER:</strong> Displacement.
        </span>
      </li>
      <li className="flex gap-2 items-center">
        <RefreshCw size={14} className="text-fuchsia-500 flex-shrink-0" />
        <span>
          <strong>2. ROTATOR CW:</strong> 90&deg; clockwise spin.
        </span>
      </li>
      <li className="flex gap-2 items-center">
        <RefreshCcw size={14} className="text-fuchsia-500 flex-shrink-0" />
        <span>
          <strong>3. ROTATOR CCW:</strong> 90&deg; counter-clockwise spin.
        </span>
      </li>
      <li className="flex gap-2 items-center">
        <Shuffle size={14} className="text-orange-400 flex-shrink-0" />
        <span>
          <strong>4. SCRAMBLER:</strong> Randomizes robot facing.
        </span>
      </li>
      <li className="flex gap-2 items-center">
        <Magnet size={14} className="text-purple-400 flex-shrink-0" />
        <span>
          <strong>5. MAGNET:</strong> Pulls adjacent robots.
        </span>
      </li>
    </ul>
  </div>
);
