import React from "react";
import { CardIcon } from "./CardIcon";
import { Link } from "react-router-dom";
import {
  ArrowLeft,
  Zap,
  Play,
  ArrowUp,
  ArrowDown,
  RotateCcw,
  RotateCw,
  Circle,
  Coins,
  Crosshair,
  Shield,
  Bomb,
  CircleDot,
  Cpu,
  Layers,
  ChevronsUp,
  EyeOff,
  RefreshCw,
  Crosshair as TargetIcon,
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
            Your goal is to be the first robit to reach the{" "}
            <span className="text-yellow-400 font-bold">coin target</span> for
            that game. The target is{" "}
            <span className="text-yellow-400 font-bold">10 coins by default,
            but the host can change it at setup</span> (anywhere from 1 to 18
            in Arcade and multiplayer), so always check Game Info for the
            target you are actually racing to. Coins come from spawner tiles
            across the arena. You are competing against AI bots or other
            players. Plan your moves carefully: collisions and hazards can
            disrupt your path!
          </p>
          <figure className="mt-6">
            <img
              src="/screenshots/arena-preview.svg"
              alt="Preview of a Robits arena: robits, coin spawners, and hazard tiles on the grid, first to the coin target"
              className="w-full rounded-xl border border-slate-800"
              loading="lazy"
            />
            <figcaption className="mt-2 text-center text-xs text-slate-500">
              The arena: program in secret, then watch every program execute interleaved.
            </figcaption>
          </figure>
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
              <div className="grid grid-cols-5 gap-2 mt-2">
                <div className="bg-slate-800 p-2 rounded flex flex-col items-center gap-1 w-full">
                  <RotateCcw size={20} className="text-fuchsia-400" />
                  <span className="text-[10px] font-bold">LEFT</span>
                </div>
                <div className="bg-slate-800 p-2 rounded flex flex-col items-center gap-1 w-full">
                  <ArrowUp size={20} className="text-cyan-400" />
                  <span className="text-[10px] font-bold">FORWARD</span>
                </div>
                <div className="bg-slate-800 p-2 rounded flex flex-col items-center gap-1 w-full">
                  <RotateCw size={20} className="text-fuchsia-400" />
                  <span className="text-[10px] font-bold">RIGHT</span>
                </div>
                <div className="bg-slate-800 p-2 rounded flex flex-col items-center gap-1 w-full">
                  <Circle size={20} className="text-slate-400" />
                  <span className="text-[10px] font-bold">STAY</span>
                </div>
                <div className="bg-fuchsia-950/50 border border-fuchsia-800/50 p-2 rounded flex flex-col items-center gap-1 w-full">
                  <Zap size={20} className="text-fuchsia-300" />
                  <span className="text-[10px] font-bold">LASER</span>
                </div>
              </div>
              <p className="text-slate-400 text-sm md:text-base">
                Those five constant moves are always available, in that
                order: Left, Forward, Right, Stay, Laser.{" "}
                <span className="font-bold text-white">Laser</span>{" "}
                is an instant beam straight ahead until a wall stops it; robits before the wall lose 1 coin.{" "}
                Backward, Shoot, Shield, Blast, and Mine are cards you
                play from your hand (the host can toggle each card type
                at setup): <span className="font-bold text-white">Backward</span> steps
                one tile back without turning. <span className="font-bold text-white">Shoot</span> fires
                a bullet that enters the next tile, then advances one tile
                each following round until it hits a robit, a wall, or the
                edge. A hit robit loses 1 coin only and is never pushed.
                A bullet that runs into another bullet pushes it, and any
                contiguous chain of bullets, one tile in its direction;
                pushed bullets keep their own direction, and a wall or
                the edge behind the chain stops the chain.{" "}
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
                <div className="bg-amber-950/50 border border-amber-800/50 p-2 rounded flex flex-col items-center gap-1 w-full">
                  <ArrowDown size={20} className="text-amber-300" />
                  <span className="text-[10px] font-bold">BACKWARD CARD</span>
                </div>
              </div>
              <p className="text-slate-500 text-xs">Shoot, Shield, Blast, Mine, and Backward above are cards, not constant moves.</p>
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
                move, oil, warp, and instant rotators resolve on
                the tile you land on, then lightning shock is checked on
                your final tile. After everyone locks in, every lightning
                tile rerolls to a fresh open tile no robit occupies,
                appears before the first move, and stays active
                throughout execution, so you cannot plan around last
                turn&apos;s lightning. Ending a move or magnet pull on
                lightning skips your next command. Magnets sweep immediately after each command, topmost
                row first, then leftmost, scanning robits in player order:
                when two magnets share an adjacent tile the first in that
                order wins unless its tile is occupied, walled, or
                sealed by walls on both sides of a diagonal corner.
                A blocked pull does not use up a robit&apos;s pull, each
                robit can be pulled at most once per turn, and magnets
                never chain-pull. Select a magnet to see its 8-tile
                pull zone; shields do not block pulls. Mine, bullet,
                and lightning landings resolve after the magnet sweep.
                The final moves always replay before a winner is
                declared, even with auto-skip on.
              </p>
              <h3 className="text-lg md:text-xl font-bold text-slate-200 uppercase tracking-wide border-b border-slate-700 pb-2 pt-4">
                3. Environment Phase
              </h3>
              <p className="text-slate-400 text-sm md:text-base">
                All coins come from spawner tiles, spread fairly across the board: most start preloaded with a coin, the rest count down the turns until a coin appears, and schedules are staggered so due turns do not bunch up. The segmented square around the tile shows one segment per turn left; spawners reload in 3-7 turns. At execution opening, a due coin spawns or is collected automatically if a robot occupies the tile. There is no global turn-end hazard phase. Oil slicks, warps, instant rotators, lightning, and magnets resolve as commands run. Conveyors act after each register: every robit on a belt rides one tile, landing on another belt waits for the next register, and turning belts never rotate your facing, so you can ride or program a move off. Belt tiles scroll only while conveyors are carrying robits, and riders glide with the belt instead of snapping; a warp ends hazard resolution for that move, so hazards on the destination wait until you move onto them.
              </p>
            </div>
          </div>
        </section>


        {/* Cards */}
        <section className="bg-slate-900/50 border border-amber-500/30 rounded-xl p-4 md:p-8 backdrop-blur-sm shadow-xl">
          <h2 className="text-2xl md:text-3xl font-orbitron font-bold text-amber-400 mb-4 flex items-center gap-3">
            <Layers className="text-amber-400 flex-shrink-0" size={28} />
            CARDS: YOUR PRIVATE HAND
          </h2>
          <p className="text-slate-300 text-sm md:text-base leading-relaxed">
            Most games deal every player a{" "}
            <span className="font-bold text-amber-300">private card hand</span>.
            The host sets the hand size at setup:{" "}
            <span className="font-bold text-white">3 cards by default, 0 (cards off), 3, or 6</span>.
            The host can enable or disable each specific card type at setup, and coins to win caps at 18. Coin spawners are always on and are not shown as a setup toggle. Your hand is yours alone: other players see only how many cards
            you hold, never which ones, and bots play from their own hands.
          </p>
          <div className="grid gap-3 mt-5 sm:grid-cols-3">
            <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-3">
              <h3 className="font-black uppercase tracking-wide text-amber-300 text-sm">Play any number</h3>
              <p className="text-slate-400 text-sm mt-1">
                <span className="text-white font-bold">Play any number of cards</span>,
                each taking one of your 7 register slots,
                and/or <span className="text-white font-bold">trash one</span>.
              </p>
            </div>
            <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-3">
              <h3 className="font-black uppercase tracking-wide text-amber-300 text-sm flex items-center gap-1.5">
                <EyeOff size={14} aria-hidden="true" /> Played vs trashed
              </h3>
              <p className="text-slate-400 text-sm mt-1">
                A played card is revealed as it executes, like any command.
                A trashed card stays secret: everyone sees that you trashed,
                never what it was.
              </p>
            </div>
            <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-3">
              <h3 className="font-black uppercase tracking-wide text-amber-300 text-sm flex items-center gap-1.5">
                <RefreshCw size={14} aria-hidden="true" /> Refill every turn
              </h3>
              <p className="text-slate-400 text-sm mt-1">
                After use or trash, your hand refills next turn.
                Cards you keep stay in hand.
              </p>
            </div>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2 mt-5">
            {[
              { icon: <ChevronsUp size={22} className="text-amber-300" />, name: "DOUBLE FORWARD", desc: "forward 2 tiles, tile by tile." },
              { icon: <span className="text-amber-300"><CardIcon type="CARD_U_TURN" size={22} /></span>, name: "U-TURN", desc: "turn 180 degrees." },
              { icon: <span className="text-amber-300"><CardIcon type="CARD_SIDESTEP_LEFT" size={22} /></span>, name: "SIDESTEP LEFT", desc: "Move one tile left, facing unchanged." },
              { icon: <span className="text-amber-300"><CardIcon type="CARD_SIDESTEP_RIGHT" size={22} /></span>, name: "SIDESTEP RIGHT", desc: "Move one tile right, facing unchanged." },
              { icon: <span className="text-amber-300"><CardIcon type="CARD_FORWARD_3" size={22} /></span>, name: "FORWARD 3", desc: "Rare. Forward 3 tiles, tile by tile." },
              { icon: <span className="text-amber-300"><CardIcon type="CARD_MAGNET_PULL" size={22} /></span>, name: "MAGNET PULL", desc: "Collect every coin next to you, diagonals included." },
              { icon: <span className="text-amber-300"><CardIcon type="CARD_WARP_ALPHA" size={22} /></span>, name: "WARP ALPHA / BETA / GAMMA", desc: "Place a named warp endpoint on an empty tile. Endpoints go only on empty tiles: apart from you standing there, no wall, hazard, coin, bullet, other robot, or existing warp. If the tile is not empty the card returns to your hand. Placed pairs use reserved colors with a letter badge (Alpha white double border, Beta blue dashed, Gamma lime dotted), distinct from board warps. Inert until its pair is placed, then the pair teleports. Two copies per deck, never reshuffled." },
            ].map((card) => (
              <div key={card.name} className="bg-amber-950/40 border border-amber-500/40 p-3 rounded-lg flex flex-col items-center gap-1.5 text-center">
                {card.icon}
                <span className="text-[11px] font-black tracking-wide text-amber-300">{card.name}</span>
                <span className="text-[11px] leading-snug text-slate-400">{card.desc}</span>
              </div>
            ))}
          </div>
          <p className="text-slate-400 text-sm mt-4">
            Card moves follow the same rules as Forward: walls, robits, and the
            board edge block them, and coins, conveyors, oil, warps, and shock
            resolve on every tile you land on. Sidesteps keep your
            facing, which makes them perfect for grabbing a coin beside you
            without spending turns rotating.
          </p>
          <figure className="mt-6">
            <img
              src="/screenshots/cards-preview.svg"
              alt="Preview of the card hand"
              className="w-full rounded-xl border border-slate-800"
              loading="lazy"
            />
            <figcaption className="mt-2 text-center text-xs text-slate-500">
              Your program sits at the top of the screen. Tap the Cards button at the bottom to open your hand; Menu, Players, and Program live beside it. Play any number of cards, and/or trash one, each turn.
            </figcaption>
          </figure>
        </section>

        {/* Bots */}
        <section className="bg-slate-900/50 border border-slate-800 rounded-xl p-4 md:p-8 backdrop-blur-sm shadow-xl">
          <h2 className="text-2xl md:text-3xl font-orbitron font-bold text-cyan-400 mb-6 flex items-center gap-3">
            <Cpu className="text-cyan-400 flex-shrink-0" size={28} />
            BOTS
          </h2>
          <p className="text-slate-300 text-sm md:text-base leading-relaxed">
            Bots in Arcade and multiplayer plan from the{" "}
            <span className="font-bold text-white">public board only</span>:
            positions, facing, and coins, plus their own card hand.
            They never see your programmed moves or your cards, and they are
            bound by the same card rules as you.
          </p>
          <div className="grid gap-3 mt-5 sm:grid-cols-3">
            <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-3">
              <h3 className="font-black uppercase tracking-wide text-rose-300 text-sm flex items-center gap-1.5">
                <TargetIcon size={14} aria-hidden="true" /> Hunters
              </h3>
              <p className="text-slate-400 text-sm mt-1">
                Offensive. They go after the coin leader and anyone close to
                the target, and spend Laser and cards eagerly.
              </p>
            </div>
            <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-3">
              <h3 className="font-black uppercase tracking-wide text-cyan-300 text-sm flex items-center gap-1.5">
                <Shield size={14} aria-hidden="true" /> Defenders
              </h3>
              <p className="text-slate-400 text-sm mt-1">
                Quiet coin collectors. They shield when threatened or leading
                and only attack a runaway leader.
              </p>
            </div>
            <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-3">
              <h3 className="font-black uppercase tracking-wide text-fuchsia-300 text-sm flex items-center gap-1.5">
                <Cpu size={14} aria-hidden="true" /> Balanced
              </h3>
              <p className="text-slate-400 text-sm mt-1">
                A mix of both: coin routes first, opportunistic pressure when
                the payoff is clear.
              </p>
            </div>
          </div>
          <ul className="mt-5 space-y-2 text-slate-400 text-sm md:text-base list-disc pl-5">
            <li>Multiplayer bots are always labeled <span className="font-bold text-white">BOT</span>.</li>
            <li>They may host starter matches or join a waiting match that has been open a while, and they lock their program from the public board.</li>
            <li>Hosts can add or remove bots, fill empty slots with bots, or set a match to humans only.</li>
            <li>Bots use the same constant moves (including Laser), the same card hand size, and only their own cards, playing Backward, Shoot, Shield, Blast, and Mine from hand like everyone else.</li>
          </ul>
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
