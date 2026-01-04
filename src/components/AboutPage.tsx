import React from "react";
import { Link } from "react-router-dom";
import {
  ArrowLeft,
  Triangle,
  RefreshCw,
  RefreshCcw,
  MoveRight,
  Waypoints,
  Droplets,
  Zap,
  Shuffle,
  Magnet,
  Play,
  ArrowUp,
  RotateCcw,
  RotateCw,
  Circle,
  Coins,
} from "lucide-react";

const AboutPage: React.FC = () => {
  return (
    <div className="min-h-screen bg-[#020617] text-slate-100 font-rajdhani p-4 md:p-8 flex flex-col items-center overflow-y-auto">
      <div className="max-w-4xl w-full space-y-8 md:space-y-12 mb-12">
        {/* Header */}
        <div className="text-center space-y-4">
          <h1 className="text-4xl md:text-6xl font-orbitron font-black text-transparent bg-clip-text bg-gradient-to-r from-cyan-400 to-fuchsia-500 tracking-tighter drop-shadow-lg break-words">
            HOW TO PLAY
          </h1>
          <p className="text-lg md:text-xl text-cyan-200/60 font-medium tracking-widest uppercase">
            Master the Grid. Outsmart the Machines.
          </p>
        </div>

        {/* Section 1: Objective */}
        <section className="bg-slate-900/50 border border-slate-800 rounded-xl p-4 md:p-8 backdrop-blur-sm shadow-xl">
          <h2 className="text-2xl md:text-3xl font-orbitron font-bold text-cyan-400 mb-4 flex items-center gap-3">
            <Coins className="text-yellow-400 flex-shrink-0" size={28} />
            OBJECTIVE
          </h2>
          <p className="text-base md:text-lg text-slate-300 leading-relaxed">
            Your goal is to collect{" "}
            <span className="text-yellow-400 font-bold">COINS</span> scattered
            across the arena. The first robot to reach the target score wins.
            You are competing against AI bots or other players. Plan your moves
            carefully—collisions and hazards can disrupt your path!
          </p>
        </section>

        {/* Section 2: Core Mechanics */}
        <section className="bg-slate-900/50 border border-slate-800 rounded-xl p-4 md:p-8 backdrop-blur-sm shadow-xl">
          <h2 className="text-2xl md:text-3xl font-orbitron font-bold text-fuchsia-500 mb-6 flex items-center gap-3">
            <Play className="text-fuchsia-500 flex-shrink-0" size={28} />
            GAMEPLAY LOOP
          </h2>
          <div className="grid md:grid-cols-2 gap-8">
            <div className="space-y-4">
              <h3 className="text-lg md:text-xl font-bold text-slate-200 uppercase tracking-wide border-b border-slate-700 pb-2">
                1. Programming Phase
              </h3>
              <p className="text-slate-400 text-sm md:text-base">
                Each turn, you must program a sequence of{" "}
                <span className="font-bold text-white">5 commands</span> for
                your robot. Choose wisely, as you cannot change them once the
                execution phase begins.
              </p>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mt-2">
                <div className="bg-slate-800 p-2 rounded flex flex-col items-center gap-1 w-full">
                  <ArrowUp size={20} className="text-cyan-400" />
                  <span className="text-[10px] font-bold">MOVE</span>
                </div>
                <div className="bg-slate-800 p-2 rounded flex flex-col items-center gap-1 w-full">
                  <RotateCcw size={20} className="text-fuchsia-400" />
                  <span className="text-[10px] font-bold">LEFT</span>
                </div>
                <div className="bg-slate-800 p-2 rounded flex flex-col items-center gap-1 w-full">
                  <RotateCw size={20} className="text-fuchsia-400" />
                  <span className="text-[10px] font-bold">RIGHT</span>
                </div>
                <div className="bg-slate-800 p-2 rounded flex flex-col items-center gap-1 w-full">
                  <Circle size={20} className="text-slate-400" />
                  <span className="text-[10px] font-bold">STAY</span>
                </div>
              </div>
            </div>
            <div className="space-y-4">
              <h3 className="text-lg md:text-xl font-bold text-slate-200 uppercase tracking-wide border-b border-slate-700 pb-2">
                2. Execution Phase
              </h3>
              <p className="text-slate-400 text-sm md:text-base">
                Watch the chaos unfold! All robots execute their commands
                step-by-step. If multiple robots try to enter the same space,
                collisions may occur.
              </p>
              <h3 className="text-lg md:text-xl font-bold text-slate-200 uppercase tracking-wide border-b border-slate-700 pb-2 pt-4">
                3. Environment Phase
              </h3>
              <p className="text-slate-400 text-sm md:text-base">
                After all moves are complete, the arena's hazards activate.
                Conveyors move, rotators spin, and magnets pull. This can
                completely change your position for the next turn!
              </p>
            </div>
          </div>
        </section>

        {/* Section 3: Hazards */}
        <section className="bg-slate-900/50 border border-slate-800 rounded-xl p-4 md:p-8 backdrop-blur-sm shadow-xl">
          <h2 className="text-2xl md:text-3xl font-orbitron font-bold text-orange-500 mb-6 flex items-center gap-3">
            <Zap className="text-orange-500 flex-shrink-0" size={28} />
            HAZARD DATABASE
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-2 gap-4">
            <div className="lg:col-span-2 space-y-4">
              <h3 className="text-lg md:text-xl font-bold text-slate-200 uppercase tracking-wide border-b border-slate-700 pb-2">
                STATIC ELEMENTS
              </h3>
              <div className="flex items-start gap-4 bg-slate-950/50 p-4 rounded-lg border border-slate-800 hover:border-slate-600/50 transition-colors">
                <div className="p-3 bg-slate-800/20 rounded-md text-slate-600 flex-shrink-0">
                  <Coins size={24} />
                </div>
                <div>
                  <h4 className="text-base md:text-lg font-bold text-yellow-600 uppercase">
                    Coin Spawner
                  </h4>
                  <p className="text-xs md:text-sm text-slate-400 mt-1">
                    Generates a new coin on its tile every N turns (indicated by
                    the number).
                  </p>
                </div>
              </div>
            </div>

            <div className="lg:col-span-2 space-y-4">
              <h3 className="text-lg md:text-xl font-bold text-slate-200 uppercase tracking-wide border-b border-slate-700 pb-2">
                INSTANT HAZARDS
              </h3>
              <p className="text-xs md:text-sm text-slate-400">
                These hazards execute immediately when a robot moves onto their
                tile.
              </p>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="flex items-start gap-4 bg-slate-950/50 p-4 rounded-lg border border-slate-800 hover:border-emerald-500/50 transition-colors">
                  <div className="p-3 bg-emerald-900/20 rounded-md text-emerald-400 flex-shrink-0 flex items-center justify-center">
                    <div className="flex flex-col items-center">
                      <Triangle size={12} fill="currentColor" />
                      <Triangle
                        size={12}
                        fill="currentColor"
                        className="-mt-1"
                      />
                      <Triangle
                        size={12}
                        fill="currentColor"
                        className="-mt-1"
                      />
                    </div>
                  </div>
                  <div>
                    <h4 className="text-base md:text-lg font-bold text-emerald-400 uppercase">
                      Conveyor
                    </h4>
                    <p className="text-xs md:text-sm text-slate-400 mt-1">
                      High-speed transit! Instantly moves a robot along its path
                      until it hits a wall or normal ground.
                    </p>
                  </div>
                </div>

                <div className="flex items-start gap-4 bg-slate-950/50 p-4 rounded-lg border border-slate-800 hover:border-indigo-500/50 transition-colors">
                  <div className="p-3 bg-indigo-900/20 rounded-md text-indigo-500 flex-shrink-0">
                    <Waypoints size={24} />
                  </div>
                  <div>
                    <h4 className="text-base md:text-lg font-bold text-indigo-500 uppercase">
                      Warp Point
                    </h4>
                    <p className="text-xs md:text-sm text-slate-400 mt-1">
                      Teleports a robot instantly to its linked partner warp
                      point. Useful for crossing the map quickly.
                    </p>
                  </div>
                </div>

                <div className="flex items-start gap-4 bg-slate-950/50 p-4 rounded-lg border border-slate-800 hover:border-blue-400/50 transition-colors">
                  <div className="p-3 bg-blue-900/20 rounded-md text-blue-400 flex-shrink-0">
                    <Droplets size={24} />
                  </div>
                  <div>
                    <h4 className="text-base md:text-lg font-bold text-blue-400 uppercase">
                      Oil Slick
                    </h4>
                    <p className="text-xs md:text-sm text-slate-400 mt-1">
                      Zero traction! Robots attempting to stop here will slide
                      one extra tile in their current direction instantly.
                    </p>
                  </div>
                </div>

                <div className="flex items-start gap-4 bg-slate-950/50 p-4 rounded-lg border border-slate-800 hover:border-yellow-300/50 transition-colors">
                  <div className="p-3 bg-yellow-900/20 rounded-md text-yellow-300 flex-shrink-0">
                    <Zap size={24} />
                  </div>
                  <div>
                    <h4 className="text-base md:text-lg font-bold text-yellow-300 uppercase">
                      Shock
                    </h4>
                    <p className="text-xs md:text-sm text-slate-400 mt-1">
                      A high-voltage field that removes the next command from
                      the robot's program queue instantly on contact.
                    </p>
                  </div>
                </div>
              </div>
            </div>

            <div className="lg:col-span-2 space-y-4">
              <h3 className="text-lg md:text-xl font-bold text-slate-200 uppercase tracking-wide border-b border-slate-700 pb-2">
                END-OF-TURN HAZARDS (Execution Order)
              </h3>
              <p className="text-xs md:text-sm text-slate-400">
                These hazards activate at the end of each turn, in the order
                listed below:
              </p>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="flex items-start gap-4 bg-slate-950/50 p-4 rounded-lg border border-slate-800 hover:border-rose-500/50 transition-colors">
                  <div className="p-3 bg-rose-900/20 rounded-md text-rose-500 flex-shrink-0">
                    <MoveRight size={24} />
                  </div>
                  <div>
                    <h4 className="text-base md:text-lg font-bold text-rose-500 uppercase">
                      1. Pusher
                    </h4>
                    <p className="text-xs md:text-sm text-slate-400 mt-1">
                      Forcefully shoves a robot one tile in the indicated
                      direction at the end of the turn.
                    </p>
                  </div>
                </div>

                <div className="flex items-start gap-4 bg-slate-950/50 p-4 rounded-lg border border-slate-800 hover:border-fuchsia-500/50 transition-colors">
                  <div className="p-3 bg-fuchsia-900/20 rounded-md text-fuchsia-500 flex-shrink-0">
                    <RefreshCw size={24} />
                  </div>
                  <div>
                    <h4 className="text-base md:text-lg font-bold text-fuchsia-500 uppercase">
                      2. Rotator CW
                    </h4>
                    <p className="text-xs md:text-sm text-slate-400 mt-1">
                      Rotates any robot standing on it 90 degrees clockwise at
                      the end of the turn.
                    </p>
                  </div>
                </div>

                <div className="flex items-start gap-4 bg-slate-950/50 p-4 rounded-lg border border-slate-800 hover:border-fuchsia-500/50 transition-colors">
                  <div className="p-3 bg-fuchsia-900/20 rounded-md text-fuchsia-500 flex-shrink-0">
                    <RefreshCcw size={24} />
                  </div>
                  <div>
                    <h4 className="text-base md:text-lg font-bold text-fuchsia-500 uppercase">
                      3. Rotator CCW
                    </h4>
                    <p className="text-xs md:text-sm text-slate-400 mt-1">
                      Rotates any robot standing on it 90 degrees
                      counter-clockwise at the end of the turn.
                    </p>
                  </div>
                </div>

                <div className="flex items-start gap-4 bg-slate-950/50 p-4 rounded-lg border border-slate-800 hover:border-orange-400/50 transition-colors">
                  <div className="p-3 bg-orange-900/20 rounded-md text-orange-400 flex-shrink-0">
                    <Shuffle size={24} />
                  </div>
                  <div>
                    <h4 className="text-base md:text-lg font-bold text-orange-400 uppercase">
                      4. Scrambler
                    </h4>
                    <p className="text-xs md:text-sm text-slate-400 mt-1">
                      A chaotic field that randomizes your robot's facing
                      direction at the end of the turn.
                    </p>
                  </div>
                </div>

                <div className="flex items-start gap-4 bg-slate-950/50 p-4 rounded-lg border border-slate-800 hover:border-purple-400/50 transition-colors">
                  <div className="p-3 bg-purple-900/20 rounded-md text-purple-400 flex-shrink-0">
                    <Magnet size={24} />
                  </div>
                  <div>
                    <h4 className="text-base md:text-lg font-bold text-purple-400 uppercase">
                      5. Magnet
                    </h4>
                    <p className="text-xs md:text-sm text-slate-400 mt-1">
                      A powerful industrial magnet that pulls any robot on an
                      adjacent square onto itself at the end of the turn.
                    </p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Footer / Back Button */}
        <div className="flex justify-center pb-8">
          <Link
            to="/"
            className="group relative flex items-center justify-center gap-3 bg-slate-800 hover:bg-cyan-600 text-white font-orbitron font-bold py-3 px-8 rounded transition-all duration-300 transform hover:scale-105 active:scale-95 border border-slate-600 hover:border-cyan-400"
          >
            <ArrowLeft size={20} />
            BACK TO MAIN MENU
          </Link>
        </div>
      </div>
    </div>
  );
};

export default AboutPage;
