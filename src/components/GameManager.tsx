import React from "react";
import { Cpu, Users, Zap, Shield, Target, Info, ShieldAlert } from "lucide-react";
import Nav from "./Nav";
import { useNavigate } from "react-router-dom";
import FeedbackButton from "./FeedbackButton";
import { useAuth } from "../contexts/AuthContext";

// --- MainMenu UI Component ---
export const MainMenuUI: React.FC<{
  isAuthenticated: boolean;
}> = ({ isAuthenticated }) => {
  const navigate = useNavigate();
  const { user } = useAuth();
  const [botCount, setBotCount] = React.useState(3);

  return (
    <div className="flex flex-col items-center py-8 w-full max-w-4xl mx-auto relative overflow-hidden">
      <div className="scanline" />

      {/* Hero Section */}
      <div className="text-center mb-12">
        <h1 className="text-7xl md:text-8xl font-orbitron font-black text-transparent bg-clip-text bg-gradient-to-r from-cyan-400 to-fuchsia-500 tracking-tighter drop-shadow-lg mb-4">
          ROBITS
        </h1>
        <p className="text-xl text-cyan-200/60 font-medium tracking-widest uppercase">
          Tactical Programming Combat
        </p>
      </div>

      {/* Game Description Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6 w-full mb-12">
        <div className="bg-slate-900/40 border border-slate-800 p-6 rounded-xl space-y-4">
          <div className="flex items-center gap-3 text-cyan-400">
            <Target size={24} />
            <h2 className="font-orbitron font-bold uppercase tracking-wider">
              The Premise
            </h2>
          </div>
          <p className="text-slate-400 text-sm leading-relaxed">
            In the neon-drenched arenas of the future, Operators command
            advanced <span className="text-cyan-300 font-bold">ROBITS</span>.
            Success requires more than just firepower—you must{" "}
            <span className="text-fuchsia-400 font-bold">program</span> your
            machine's entire sequence of moves before seeing what your opponents
            have planned.
          </p>
        </div>

        <div className="bg-slate-900/40 border border-slate-800 p-6 rounded-xl space-y-4">
          <div className="flex items-center gap-3 text-fuchsia-400">
            <Zap size={24} />
            <h2 className="font-orbitron font-bold uppercase tracking-wider">
              Core Gameplay
            </h2>
          </div>
          <p className="text-slate-400 text-sm leading-relaxed">
            Queue up 7 commands—Move, Turn, or Stay. Watch as the field
            transforms! Navigate treacherous
            <span className="text-slate-200 font-bold"> Hazards</span> like
            Conveyors, Warps, and Scramblers. Be the first to collect 10 credits
            to claim victory.
          </p>
        </div>
      </div>

      {/* Feature Cards */}
      <div className="w-full space-y-4 mb-12">
        <h3 className="text-[10px] font-black text-slate-500 uppercase tracking-[0.3em] text-center">
          System Features
        </h3>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="bg-slate-900/20 border border-slate-800/50 p-4 rounded-lg flex flex-col items-center text-center gap-2">
            <Cpu className="text-cyan-500/50" size={20} />
            <span className="text-xs font-bold text-slate-300 uppercase">
              Arcade Mode
            </span>
            <p className="text-[10px] text-slate-500">
              Test your programs against high-level AI bots.
            </p>
          </div>
          <div className="bg-slate-900/20 border border-slate-800/50 p-4 rounded-lg flex flex-col items-center text-center gap-2">
            <Users className="text-fuchsia-500/50" size={20} />
            <span className="text-xs font-bold text-slate-300 uppercase">
              Multiplayer
            </span>
            <p className="text-[10px] text-slate-500">
              Battle up to 10 human operators in real-time matches.
            </p>
          </div>
          <div className="bg-slate-900/20 border border-slate-800/50 p-4 rounded-lg flex flex-col items-center text-center gap-2">
            <Shield className="text-emerald-500/50" size={20} />
            <span className="text-xs font-bold text-slate-300 uppercase">
              Async Turns
            </span>
            <p className="text-[10px] text-slate-500">
              Lock in your moves when you're ready. 24h turn window.
            </p>
          </div>
        </div>
      </div>

      {/* Call to Action */}
      <div className="flex flex-col items-center gap-4 bg-slate-900/30 p-6 rounded-2xl border border-slate-800/50 backdrop-blur-sm">
        <div className="flex flex-col items-center gap-2 mb-2">
            <span className="text-[10px] font-black text-cyan-500 uppercase tracking-[0.3em]">Combatant Density</span>
            <div className="flex items-center gap-2 bg-slate-950 p-1 rounded-lg border border-slate-800">
                {[1, 3, 5, 9].map(n => (
                    <button
                        key={n}
                        onClick={() => setBotCount(n)}
                        className={`px-4 py-1.5 rounded font-orbitron font-black text-sm transition-all ${
                            botCount === n 
                            ? "bg-cyan-500 text-slate-950 shadow-[0_0_15px_rgba(6,182,212,0.4)]" 
                            : "text-slate-500 hover:text-slate-300"
                        }`}
                    >
                        {n}
                    </button>
                ))}
                <div className="w-px h-4 bg-slate-800 mx-1" />
                <input 
                    type="number" 
                    min="1" 
                    max="9" 
                    value={botCount}
                    onChange={(e) => setBotCount(Math.min(9, Math.max(1, parseInt(e.target.value) || 1)))}
                    className="w-12 bg-transparent text-center font-orbitron font-black text-sm text-cyan-400 focus:outline-none"
                />
            </div>
            <p className="text-[9px] text-slate-600 uppercase font-bold tracking-widest mt-1">Select number of AI opponents</p>
        </div>

        <button
          onClick={async () => {
            // Navigate to Arcade which handles initialization for both logged-in and guest users
            navigate(`/arcade?botCount=${botCount}`);
          }}
          className="group relative flex items-center justify-center gap-3 bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-orbitron font-black py-4 px-12 rounded-sm transition-all duration-300 transform hover:scale-105 active:scale-95 neon-glow-cyan"
        >
          INITIALIZE ARCADE MODE
        </button>

        <div className="flex flex-col md:flex-row items-center gap-6 md:gap-8 mt-4">
            <a
            href="/about"
            className="flex items-center gap-2 text-slate-500 hover:text-cyan-400 transition-colors uppercase text-xs font-black tracking-widest group"
            >
            <Info size={14} className="group-hover:animate-pulse" />
            Access Tactical Manual
            </a>
            <FeedbackButton variant="footer" />
            {user?.username === "Enirrisky" && (
              <button
                onClick={() => navigate("/admin")}
                className="flex items-center gap-2 text-red-500 hover:text-red-400 transition-colors uppercase text-xs font-black tracking-widest group"
              >
                <ShieldAlert size={14} className="group-hover:animate-pulse" />
                Admin Command
              </button>
            )}
        </div>
      </div>
    </div>
  );
};

// --- GameManager Component ---
const GameManager: React.FC<{ isAuthenticated: boolean }> = ({
  isAuthenticated,
}) => {
  return (
    <div className="min-h-screen text-slate-100 selection:bg-cyan-500 selection:text-white font-rajdhani bg-[#020617]">
      <div className="p-4 md:p-8 flex flex-col items-center">
        <Nav />
        <MainMenuUI isAuthenticated={isAuthenticated} />
      </div>
    </div>
  );
};

export default GameManager; // Export GameManager as the default export
