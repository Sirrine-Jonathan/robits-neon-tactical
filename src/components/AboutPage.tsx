import React from "react";
import { Link } from "react-router-dom";
import {
  ArrowLeft,
  Zap,
  Play,
  ArrowUp,
  RotateCcw,
  RotateCw,
  Circle,
  Coins,
  Crosshair,
  Shield,
  Bomb,
  CircleDot,
  Cpu,
} from "lucide-react";
import Nav from "./Nav";
import { HazardIntelContent } from "./HazardIntelContent";

const AboutPage: React.FC = () => {
  return (
    <div className="min-h-screen bg-[#020617] text-slate-100 font-rajdhani p-4 md:p-8 flex flex-col items-center overflow-y-auto">
      <Nav />
      <div className="max-w-4xl w-full space-y-8 md:space-y-12 mb-12">
        {/* Header */}
        <div className="text-center space-y-4">
          <h1 className="text-4xl md:text-6xl font-orbitron font-black text-transparent bg-clip-text bg-gradient-to-r from-cyan-400 to-fuchsia-500 tracking-tighter drop-shadow-lg break-words">
            HOW TO PLAY
          </h1>
          <p className="text-lg md:text-xl text-cyan-200 font-medium tracking-widest uppercase">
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
            <span className="text-yellow-400 font-bold">10 COINS</span> scattered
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
                <span className="font-bold text-white">7 commands</span> for
                your robot. Choose wisely, as you cannot change them once the
                execution phase begins.
              </p>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mt-2">
                <div className="bg-slate-800 p-2 rounded flex flex-col items-center gap-1 w-full">
                  <ArrowUp size={20} className="text-cyan-400" />
                  <span className="text-[10px] font-bold">FORWARD</span>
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
              <p className="text-slate-400 text-sm md:text-base">
                Plus any special moves the host chose at setup, from none
                to all five: <span className="font-bold text-white">Shoot</span> fires
                a bullet that enters the next tile, then advances one tile
                each following round until it hits a robit, a wall, or the
                edge. A hit robit loses 1 coin only and is never pushed.
                A bullet that runs into another bullet pushes it, and any
                contiguous chain of bullets, one tile in its direction;
                pushed bullets keep their own direction, and a wall or
                the edge behind the chain stops the chain. <span className="font-bold text-white">Laser</span>{" "}
                is an instant beam across the whole line.{" "}
                <span className="font-bold text-white">Shield</span> protects
                you for the rest of the turn and blocks one hit.{" "}
                <span className="font-bold text-white">Mine</span> is hidden
                on your tile: only you see its marker, placement shows
                during execution and then hides again, and an explosion
                reveals it. It is inactive while you stand on it, arms
                when you leave, and then the next robit to land there,
                including you, loses 1 coin.{" "}
                <span className="font-bold text-white">Blast</span> shocks all
                8 tiles around you; robits hit lose one programmable slot
                next turn.
              </p>
              <div className="grid grid-cols-3 sm:grid-cols-5 gap-2 mt-2">
                <div className="bg-fuchsia-950/50 border border-fuchsia-800/50 p-2 rounded flex flex-col items-center gap-1 w-full">
                  <Crosshair size={20} className="text-fuchsia-300" />
                  <span className="text-[10px] font-bold">SHOOT</span>
                </div>
                <div className="bg-fuchsia-950/50 border border-fuchsia-800/50 p-2 rounded flex flex-col items-center gap-1 w-full">
                  <Shield size={20} className="text-fuchsia-300" />
                  <span className="text-[10px] font-bold">SHIELD</span>
                </div>
                <div className="bg-fuchsia-950/50 border border-fuchsia-800/50 p-2 rounded flex flex-col items-center gap-1 w-full">
                  <Bomb size={20} className="text-fuchsia-300" />
                  <span className="text-[10px] font-bold">BLAST</span>
                </div>
                <div className="bg-fuchsia-950/50 border border-fuchsia-800/50 p-2 rounded flex flex-col items-center gap-1 w-full">
                  <CircleDot size={20} className="text-fuchsia-300" />
                  <span className="text-[10px] font-bold">MINE</span>
                </div>
                <div className="bg-fuchsia-950/50 border border-fuchsia-800/50 p-2 rounded flex flex-col items-center gap-1 w-full">
                  <Zap size={20} className="text-fuchsia-300" />
                  <span className="text-[10px] font-bold">LASER</span>
                </div>
              </div>
            </div>
            <div className="space-y-4">
              <h3 className="text-lg md:text-xl font-bold text-slate-200 uppercase tracking-wide border-b border-slate-700 pb-2">
                2. Execution Phase
              </h3>
              <p className="text-slate-400 text-sm md:text-base">
                Turns are interleaved: command slot 1 runs for every robit
                in player order, then slot 2, and so on. Bullets advance
                one tile at the start of each round, so a shield raised in
                an earlier round can block one arriving later. Within a
                move, conveyor, oil, warp, and instant rotators resolve on
                the tile you land on, then lightning shock is checked on
                your final tile. Just before execution, every lightning
                tile rerolls to a fresh open tile no robit occupies, so
                you cannot plan around last turn&apos;s lightning. Magnets sweep immediately after each command, topmost
                row first, then leftmost, scanning robits in player order:
                when two magnets share an adjacent tile the first in that
                order wins unless its tile is blocked, and each robit can
                be pulled at most once per turn, so magnets never
                chain-pull. Mine and bullet landings resolve after the
                magnet sweep.
              </p>
              <h3 className="text-lg md:text-xl font-bold text-slate-200 uppercase tracking-wide border-b border-slate-700 pb-2 pt-4">
                3. Environment Phase
              </h3>
              <p className="text-slate-400 text-sm md:text-base">
                All coins come from spawner tiles, spread fairly across the board: most start preloaded with a coin, the rest count down the turns until a coin appears, and schedules are staggered so due turns do not bunch up. The segmented square around the tile shows one segment per turn left; spawners reload in 3-7 turns. At execution opening, a due coin spawns or is collected automatically if a robot occupies the tile. There is no global turn-end hazard phase: conveyors, oil slicks, warps, instant rotators, lightning, and magnets all resolve immediately as commands run. Conveyor chains never form a cycle or point head-on, so a belt always lets go; a warp ends hazard resolution for that move, so hazards on the destination wait until you move onto them.
              </p>
            </div>
          </div>
        </section>

        {/* Bots */}
        <section className="bg-slate-900/50 border border-slate-800 rounded-xl p-4 md:p-8 backdrop-blur-sm shadow-xl">
          <h2 className="text-2xl md:text-3xl font-orbitron font-bold text-cyan-400 mb-6 flex items-center gap-3">
            <Cpu className="text-cyan-400 flex-shrink-0" size={28} />
            BOTS
          </h2>
          <p className="text-slate-400 text-sm md:text-base">
            Bots in Arcade and multiplayer plan from the public board only: positions, facing,
            and coins. They never see your programmed moves. Each bot has a
            style: hunters go after the leader and anyone close to winning,
            defenders play for coins and shield when threatened or leading,
            and balanced bots mix both. They use whichever two special
            moves the game was set up with. Multiplayer bots are always
            labeled BOT, may host starter games or join a waiting game
            that has been open a while, and lock their program from the
            public board. Hosts can add or remove bots, fill empty slots
            with bots, or set a game to humans only.
          </p>
        </section>

        {/* Section 3: Hazards */}
        <section className="bg-slate-900/50 border border-slate-800 rounded-xl p-4 md:p-8 backdrop-blur-sm shadow-xl">
          <h2 className="text-2xl md:text-3xl font-orbitron font-bold text-orange-500 mb-6 flex items-center gap-3">
            <Zap className="text-orange-500 flex-shrink-0" size={28} />
            HAZARD DATABASE
          </h2>
          <HazardIntelContent />
        </section>

        <section className="bg-slate-900/50 border border-slate-800 rounded-xl p-4 md:p-8 backdrop-blur-sm shadow-xl">
          <h2 className="text-2xl md:text-3xl font-orbitron font-bold text-cyan-400 mb-4">BOTS &amp; DEVELOPERS</h2>
          <p className="text-slate-300">Building a bot or handing the game to an LLM? Read the{" "}
            <Link className="text-cyan-400 underline" to="/developers">developer docs</Link> or{" "}
            <a className="text-cyan-400 underline" href="/llms.txt">/llms.txt</a> for WebMCP tools, the authenticated API, and webhooks.</p>
        </section>

        <section className="bg-slate-900/50 border border-slate-800 rounded-xl p-4 md:p-8 backdrop-blur-sm shadow-xl">
          <h2 className="text-2xl md:text-3xl font-orbitron font-bold text-cyan-400 mb-4">YOUR ACCOUNT &amp; PRIVACY</h2>
          <p className="text-slate-300">
            You can delete your account any time in Profile &gt; Settings
            &gt; Danger Zone. Deletion removes your sign-in, profile,
            friends, blocks, API tokens, webhooks, and notifications. Games you
            played remain in other players&apos; history with your robot
            shown as &ldquo;Deleted player&rdquo;. Deleting does not
            transfer a paid unlock to a new account or refund it
            automatically; payment records are kept by Stripe for
            tax and accounting.
          </p>
          <p className="text-slate-300 mt-3">
            You can block another operator from their profile. Blocking
            hides each of you from the other: neither of you sees the
            other&apos;s joinable games or full profile, and neither can
            invite or friend the other. Games you are already in
            together stay playable, and you can unblock later from the
            same profile.
          </p>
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
