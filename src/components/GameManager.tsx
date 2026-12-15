import React from "react";
import { Cpu, Users, Shield, Target, Grid, Info, ShieldAlert } from "lucide-react";
import Nav from "./Nav";
import { useNavigate } from "react-router-dom";
import FeedbackButton from "./FeedbackButton";
import { useAuth } from "../contexts/AuthContext";
import { HAZARD_OPTIONS } from "./CreateGameModal";
import { SpecialMove } from "../types";
import { normalizeSpecialMoves } from "../game/specials";
import { SpecialMovePicker } from "./SpecialMovePicker";

import { API_BASE_URL, COINS_TO_WIN, GRID_SIZE } from "../game/utils";

interface ArcadeStatus {
    exists: boolean;
    gameId?: number;
    turn?: number;
    botCount?: number;
    botStats?: { name: string; coins: number }[];
}

// --- MainMenu UI Component ---
export const MainMenuUI: React.FC<{
  isAuthenticated: boolean;
}> = ({ isAuthenticated }) => {
  const navigate = useNavigate();
  const { user, token } = useAuth();
  const [botCount, setBotCount] = React.useState(3);
  const [gridSize, setGridSize] = React.useState(GRID_SIZE);
  const [coinsToWin, setCoinsToWin] = React.useState(COINS_TO_WIN);
  const [turnSequencing, setTurnSequencing] = React.useState<"SEQUENTIAL" | "INTERLEAVED">("SEQUENTIAL");
  const [enabledHazards, setEnabledHazards] = React.useState(HAZARD_OPTIONS.map(({ id }) => id));
  const [showHazards, setShowHazards] = React.useState(false);
  const [specialMoves, setSpecialMoves] = React.useState<SpecialMove[]>(normalizeSpecialMoves(undefined));
  const [arcadeStatus, setArcadeStatus] = React.useState<ArcadeStatus | null>(null);
  const [isStartingNew, setIsStartingNew] = React.useState(false);

  const fetchArcadeStatus = async () => {
    const storageKey = isAuthenticated && user?.userId ? `arcade_state_${user.userId}` : "guest_arcade_state";
    const saved = localStorage.getItem(storageKey);
    if (saved) {
      try {
        const state = JSON.parse(saved);
        setArcadeStatus({
          exists: true,
          turn: state.turnCount,
          botCount: state.enemies.length,
          botStats: state.enemies.map((e: any) => ({ name: e.name, coins: e.coins }))
        });
        return;
      } catch (e) {
        localStorage.removeItem(storageKey);
      }
    }

    if (isAuthenticated && user?.userId && token) {
      try {
        const response = await fetch(`${API_BASE_URL}/get-singleplayer-game?checkOnly=true`, {
          headers: { Authorization: "Bearer " + token },
        });
        if (response.ok) {
          setArcadeStatus(await response.json());
          return;
        }
      } catch (e) {
        // Keep the local campaign available if the legacy lookup fails.
      }
    }
    setArcadeStatus({ exists: false });
  };

  React.useEffect(() => {
    fetchArcadeStatus();
  }, [isAuthenticated, user?.userId, token]);
  const accountPitch = (compact: boolean) => (
    <section
      aria-labelledby="account-pitch-heading"
      className={`w-full ${compact ? "max-w-lg" : "max-w-3xl"} rounded-2xl border border-fuchsia-500/40 bg-fuchsia-500/10 p-6 text-center space-y-3`}
    >
      <h2 id="account-pitch-heading" className="text-2xl font-orbitron font-black text-fuchsia-300 uppercase tracking-wide">
        Create a free account
      </h2>
      <p className="text-slate-200">
        Arcade mode is free with no account. An account unlocks multiplayer
        matches against other operators, friends and rematches, turn
        deadlines with reminders, and your own robot pattern and ship shape
        that follow you into every game.
      </p>
      <div className="flex flex-col sm:flex-row justify-center gap-3 pt-1">
        <button
          onClick={() => navigate("/register")}
          className="bg-fuchsia-500 hover:bg-fuchsia-400 text-slate-950 font-orbitron font-black py-3 px-8 rounded-sm transition-all hover:scale-105 active:scale-95"
        >
          CREATE ACCOUNT
        </button>
        <button
          onClick={() => navigate("/login")}
          className="border border-slate-600 hover:border-cyan-400 text-slate-200 hover:text-cyan-300 font-orbitron font-bold py-3 px-8 rounded-sm transition-colors"
        >
          LOG IN
        </button>
      </div>
    </section>
  );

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

      {!isAuthenticated && !arcadeStatus?.exists && (
        <div className="w-full flex justify-center mb-12">{accountPitch(false)}</div>
      )}

      {/* Selling points */}
      <div className="w-full space-y-4 mb-12">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="bg-slate-900/20 border border-slate-800/50 p-4 rounded-lg flex flex-col items-center text-center gap-2">
            <Cpu className="text-cyan-500/50" size={20} />
            <span className="text-xs font-bold text-slate-300 uppercase">
              Arcade Mode
            </span>
            <p className="text-xs text-slate-500">
              Program moves. Outsmart tactical AI.
            </p>
          </div>
          <div className="bg-slate-900/20 border border-slate-800/50 p-4 rounded-lg flex flex-col items-center text-center gap-2">
            <Users className="text-fuchsia-500/50" size={20} />
            <span className="text-xs font-bold text-slate-300 uppercase">
              Multiplayer
            </span>
            <p className="text-xs text-slate-500">
              Challenge other operators in multiplayer battles.
            </p>
          </div>
          <div className="bg-slate-900/20 border border-slate-800/50 p-4 rounded-lg flex flex-col items-center text-center gap-2">
            <Shield className="text-emerald-500/50" size={20} />
            <span className="text-xs font-bold text-slate-300 uppercase">
              Async Turns
            </span>
            <p className="text-xs text-slate-500">
              Plan at your pace with 24-hour turns.
            </p>
          </div>
        </div>
      </div>

      {/* Call to Action */}
      <div className="flex flex-col items-center gap-4 bg-slate-900/30 p-6 rounded-2xl border border-slate-800/50 backdrop-blur-sm w-full max-w-lg">
        {arcadeStatus?.exists && !isStartingNew ? (
          <div className="w-full space-y-4">
             <div className="flex flex-col items-center gap-2 mb-4">
                <div className="flex items-center gap-2 text-cyan-400">
                    <Cpu size={20} className="animate-pulse" />
                    <span className="text-sm font-black uppercase tracking-widest">Active Arcade Session Detected</span>
                </div>
                <div className="flex gap-4 text-[10px] text-slate-500 uppercase font-bold">
                    <span>Turn {arcadeStatus.turn}</span>
                    <span>{arcadeStatus.botCount} Opponents</span>
                </div>
                <div className="flex flex-wrap justify-center gap-2 mt-2">
                    {arcadeStatus.botStats?.map((bot, i) => (
                        <div key={i} className="bg-slate-950/50 px-2 py-1 rounded border border-slate-800 text-[9px] flex items-center gap-1.5">
                            <span className="text-slate-400">{bot.name}</span>
                            <span className="text-yellow-500 font-bold">{bot.coins}C</span>
                        </div>
                    ))}
                </div>
             </div>

             <div className="flex flex-col gap-3">
                <button
                    onClick={() => navigate("/arcade")}
                    className="w-full bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-orbitron font-black py-4 px-12 rounded-sm transition-all duration-300 transform hover:scale-105 active:scale-95 neon-glow-cyan"
                >
                    CONTINUE YOUR ARCADE GAME
                </button>
                <button
                    onClick={() => setIsStartingNew(true)}
                    className="w-full border border-rose-500/50 bg-rose-500/10 hover:bg-rose-500/20 text-white hover:text-rose-300 py-3 rounded font-orbitron text-xs font-bold tracking-widest transition-colors"
                >
                    START NEW CAMPAIGN · OVERWRITES PROGRESS
                </button>
             </div>
          </div>
        ) : (
          <div className="w-full flex flex-col items-center gap-4">
            {isStartingNew && (
                <div className="bg-rose-500/10 border border-rose-500/20 p-3 rounded text-center mb-2">
                    <p className="text-[10px] text-rose-400 font-bold uppercase tracking-wider">Warning: This will terminate your current session</p>
                </div>
            )}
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

            <div className="w-full space-y-4">
                <label className="block space-y-2">
                    <span className="flex justify-between text-[10px] font-black text-cyan-500 uppercase tracking-[0.3em]">
                        <span className="flex items-center gap-2"><Grid size={14} /> Arena Scale</span>
                        <span className="font-mono">{gridSize}x{gridSize}</span>
                    </span>
                    <input
                        aria-label="Arcade board size"
                        type="range"
                        min="4"
                        max="20"
                        step="2"
                        value={gridSize}
                        onChange={(e) => setGridSize(parseInt(e.target.value))}
                        className="w-full h-1.5 bg-slate-800 rounded-lg appearance-none cursor-pointer accent-cyan-500"
                    />
                </label>
                <label className="block space-y-2">
                    <span className="flex justify-between text-[10px] font-black text-cyan-500 uppercase tracking-[0.3em]">
                        <span className="flex items-center gap-2"><Target size={14} /> Objective Target</span>
                        <span className="font-mono">{coinsToWin} Coins</span>
                    </span>
                    <input
                        aria-label="Coins required to win"
                        type="range"
                        min="1"
                        max="50"
                        value={coinsToWin}
                        onChange={(e) => setCoinsToWin(parseInt(e.target.value))}
                        className="w-full h-1.5 bg-slate-800 rounded-lg appearance-none cursor-pointer accent-cyan-500"
                    />
                </label>
            </div>

            <label className="block w-full space-y-2">
                <span className="text-[10px] font-black text-cyan-500 uppercase tracking-[0.3em]">Turn Sequencing</span>
                <select
                    aria-label="Turn sequencing"
                    value={turnSequencing}
                    onChange={(e) => setTurnSequencing(e.target.value as "SEQUENTIAL" | "INTERLEAVED")}
                    className="w-full bg-slate-800 text-cyan-300 border border-slate-700 rounded px-3 py-2 text-sm"
                >
                    <option value="SEQUENTIAL">Full turns in order</option>
                    <option value="INTERLEAVED">One command at a time</option>
                </select>
            </label>

            <div className="w-full text-left">
                <SpecialMovePicker value={specialMoves} onChange={setSpecialMoves} />
            </div>

            <div className="w-full">
                <button
                    type="button"
                    aria-expanded={showHazards}
                    onClick={() => setShowHazards(!showHazards)}
                    className="w-full flex justify-between items-center text-[10px] font-black text-slate-400 uppercase tracking-widest hover:text-cyan-400 transition-colors"
                >
                    <span className="flex items-center gap-2"><ShieldAlert size={14} /> Hazard Protocols</span>
                    <span className="text-cyan-500">{enabledHazards.length} Active</span>
                </button>
                {showHazards && (
                    <div className="grid grid-cols-2 gap-2 mt-3">
                        {HAZARD_OPTIONS.map(({ id, label }) => (
                            <label key={id} className="flex items-center gap-2 text-[10px] text-slate-400">
                                <input
                                    type="checkbox"
                                    checked={enabledHazards.includes(id)}
                                    disabled={id === "COIN_SPAWNER"}
                                    title={id === "COIN_SPAWNER" ? "Required for coin spawning" : undefined}
                                    onChange={() => {
                                        if (id === "COIN_SPAWNER") return;
                                        setEnabledHazards(current =>
                                            current.includes(id)
                                                ? current.filter(hazard => hazard !== id)
                                                : [...current, id]
                                        );
                                    }}
                                    className="accent-cyan-500"
                                />
                                {label}
                            </label>
                        ))}
                    </div>
                )}
            </div>

            <button
              onClick={async () => {
                const params = new URLSearchParams({
                  botCount: String(botCount),
                  gridSize: String(gridSize),
                  coinsToWin: String(coinsToWin),
                  turnSequencing,
                  enabledHazards: enabledHazards.join(","),
                  specialMoves: specialMoves.join(","),
                });
                if (arcadeStatus?.exists) params.set("forceNew", "true");
                navigate(`/arcade?${params.toString()}`);
              }}
              className="w-full bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-orbitron font-black py-4 px-12 rounded-sm transition-all duration-300 transform hover:scale-105 active:scale-95 neon-glow-cyan"
            >
              INITIALIZE ARCADE MODE
            </button>
            {isStartingNew && (
                <button
                    onClick={() => setIsStartingNew(false)}
                    className="text-sm text-white underline underline-offset-4 hover:text-cyan-300 uppercase font-bold tracking-widest transition-colors"
                >
                    Back to current session
                </button>
            )}
          </div>
        )}

        {!isAuthenticated && arcadeStatus?.exists && accountPitch(true)}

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
