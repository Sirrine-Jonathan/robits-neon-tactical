import React, { useState, useCallback } from "react";
import {
  GameState,
  Team,
  Direction,
  CommandType,
  Command,
  RobotState,
  BattleState,
  Position,
  Hazard,
} from "../../types"; // Assuming types.ts is correctly located at ../../types
import {
  GRID_SIZE,
  DIRECTIONS,
  isSamePos,
  PLAYER_MAX_COMMANDS,
  BOT_MAX_COMMANDS,
  COINS_TO_WIN,
} from "../../constants"; // Assuming constants.ts is correctly located at ../../constants
import { getEnemyMove } from "../../services/geminiService"; // Assuming geminiService.ts is correctly located
import {
  Play,
  RotateCcw,
  ArrowUp,
  RotateCw,
  Coins,
  BrickWall,
  Bot,
  User,
  Waypoints,
  MoveRight,
  RefreshCw,
  RefreshCcw,
  Triangle,
  Cpu,
  Zap,
  Droplets,
  Circle,
  Shuffle,
  Magnet,
  ChevronDown,
  ChevronUp,
} from "lucide-react";
import BattleArena from "./BattleArena"; // <-- Added missing import

// --- Utility Components ---
const Accordion: React.FC<{
  title: string;
  children: React.ReactNode;
  defaultOpen?: boolean;
}> = ({ title, children, defaultOpen = false }) => {
  const [isOpen, setIsOpen] = useState(defaultOpen);
  return (
    <div className="border border-slate-800 rounded-md overflow-hidden bg-slate-900/30">
      <button
        onClick={() => setIsOpen(!isOpen)}
        className="w-full flex items-center justify-between p-2 text-[10px] font-bold text-slate-400 uppercase tracking-widest hover:bg-slate-800/50 transition-colors"
      >
        <span className="flex items-center gap-2">
          <Cpu size={12} /> {title}
        </span>
        {isOpen ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
      </button>
      {isOpen && (
        <div className="p-2 border-t border-slate-800/50">{children}</div>
      )}
    </div>
  );
};

// --- MainMenu UI Component ---
// This component is responsible for rendering the menu screen buttons.
// It receives callbacks to handle user interactions.
export const MainMenuUI: React.FC<{
  onStartSinglePlayer: () => void;
  onEnterArena: () => void;
  isAuthenticated: boolean;
}> = ({ onStartSinglePlayer, onEnterArena, isAuthenticated }) => (
  <div className="flex flex-col items-center justify-center min-h-screen relative overflow-hidden bg-[#020617]">
    <div className="scanline" />
    <h1 className="text-7xl font-orbitron font-black text-transparent bg-clip-text bg-gradient-to-r from-cyan-400 to-fuchsia-500 mb-8 tracking-tighter drop-shadow-lg text-center px-4">
      ROBITS
    </h1>
    <p className="text-xl text-cyan-200/60 font-medium mb-12 tracking-widest uppercase">
      Turn based robot battle!
    </p>
    <div className="flex flex-col gap-2 mx-6 w-[80%] max-w-sm">
      <button
        onClick={onStartSinglePlayer} // Calls the function passed from GameManager
        className="group relative flex items-center justify-center gap-3 bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-orbitron font-bold py-4 px-10 rounded-sm transition-all duration-300 transform hover:scale-105 active:scale-95 neon-glow-cyan"
      >
        <Play size={24} fill="currentColor" /> SINGLE PLAYER
      </button>
      <a
        href="/arena" // This link navigates to the arena route, which is handled by App.tsx
        className="group relative flex items-center justify-center gap-3 bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-orbitron font-bold py-4 px-10 rounded-sm transition-all duration-300 transform hover:scale-105 active:scale-95 neon-glow-cyan"
      >
        <Play size={24} fill="currentColor" /> ENTER ARENA
      </a>
      <a
        href="/about"
        className="group relative flex items-center justify-center gap-3 bg-slate-800 hover:bg-slate-700 text-cyan-400 font-orbitron font-bold py-3 px-10 rounded-sm transition-all duration-300 transform hover:scale-105 active:scale-95 border border-slate-700 hover:border-cyan-500"
      >
        <Cpu size={20} /> ABOUT / HOW TO PLAY
      </a>
    </div>
  </div>
);

// --- GameManager Component ---
// This component manages the game state (MENU, BATTLE) and renders the appropriate screen.
const GameManager: React.FC<{ isAuthenticated: boolean }> = ({
  isAuthenticated,
}) => {
  const [gameState, setGameState] = useState<GameState>(GameState.MENU);

  console.log("GameManager rendering. Current gameState:", gameState); // Debug log for state

  const startSinglePlayerBattle = useCallback(() => {
    console.log(
      "startSinglePlayerBattle called. Attempting to set gameState to BATTLE."
    );
    setGameState(GameState.BATTLE);
  }, []);

  const quitBattle = useCallback(() => {
    console.log("quitBattle called. Setting gameState back to MENU.");
    setGameState(GameState.MENU);
  }, []);

  return (
    <div className="min-h-screen text-slate-100 selection:bg-cyan-500 selection:text-white font-rajdhani bg-[#020617]">
      {gameState === GameState.MENU && (
        <MainMenuUI
          onStartSinglePlayer={startSinglePlayerBattle}
          onEnterArena={() => {
            /* Navigation to /arena handled by the link itself */
          }}
          isAuthenticated={isAuthenticated}
        />
      )}
      {gameState === GameState.BATTLE && <BattleArena onQuit={quitBattle} />}
      {/* Optionally, add a GAMEOVER state */}
    </div>
  );
};

export default GameManager; // Export GameManager as the default export
