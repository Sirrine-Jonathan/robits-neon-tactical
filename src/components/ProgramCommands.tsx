import { ArrowUp, Circle, RotateCcw, RotateCw } from "lucide-react";
import { CommandType } from "../../types";
import { PLAYER_MAX_COMMANDS } from "../../constants";

export function ProgramCommands({
  commandQueue,
  setCommandQueue,
  addToQueue,
  executeTurn,
  battle,
  isGameOver,
}) {
  return (
    <div className="w-full max-w-7xl mt-2 bg-slate-900 border-t border-slate-800 p-3 rounded-t-xl shadow-[0_-10px_20px_rgba(0,0,0,0.5)] relative">
      <div className="flex justify-between items-center mb-2 px-1">
        <div className="text-[10px] font-black text-cyan-400 uppercase tracking-[0.2em]">
          Tactical Planning: Turn {battle.turnCount}
        </div>
        {commandQueue.length > 0 && battle.phase === "PROGRAMMING" && (
            <button 
                onClick={() => setCommandQueue([])}
                className="text-[9px] font-black text-rose-500 hover:text-rose-400 transition-colors uppercase tracking-widest flex items-center gap-1 group"
            >
                <div className="w-1.5 h-1.5 rounded-full bg-rose-500 group-hover:animate-ping" />
                Clear Buffer
            </button>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 items-center">
        {/* Current Queue */}
        <div className="lg:col-span-2">
          <div className="flex items-center justify-center gap-2 bg-slate-950 p-2 rounded-lg border border-slate-800 overflow-x-auto min-h-[60px]">
            {/* Increased min-height */}
            {commandQueue.map((cmd) => (
              <button
                key={cmd.id}
                onClick={() =>
                  setCommandQueue(commandQueue.filter((c) => c.id !== cmd.id))
                }
                className="h-12 w-12 bg-slate-800 hover:bg-rose-900/50 border border-slate-700 hover:border-rose-500 rounded-md flex items-center justify-center text-white transition-all transform active:scale-90 flex-1" // Increased button size
              >
                {cmd.type === CommandType.MOVE_FORWARD && <ArrowUp size={20} />}
                {cmd.type === CommandType.TURN_LEFT && <RotateCcw size={20} />}
                {cmd.type === CommandType.TURN_RIGHT && <RotateCw size={20} />}
                {cmd.type === CommandType.STAY && <Circle size={20} />}{" "}
                {/* Increased icon size */}
              </button>
            ))}
            {Array.from({
              length: PLAYER_MAX_COMMANDS - commandQueue.length,
            }).map((_, i) => (
              <div
                key={i}
                className="h-12 w-12 bg-slate-900/20 border border-dashed border-slate-800 rounded-md" // Increased button size
              />
            ))}
          </div>
        </div>

        {/* Action Buttons */}
        <div className="flex gap-2">
          <div className="grid grid-cols-4 gap-1 flex-grow">
            <button
              disabled={
                commandQueue.length >= PLAYER_MAX_COMMANDS ||
                battle.phase !== "PROGRAMMING"
              }
              onClick={() => addToQueue(CommandType.TURN_LEFT)}
              className="bg-slate-800 hover:bg-slate-700 p-2 rounded text-[9px] font-bold text-slate-300 flex flex-col items-center gap-1 transition-all active:bg-cyan-900/40" // Increased font size
            >
              <RotateCcw size={18} /> {/* Increased icon size */}
              LEFT
            </button>
            <button
              disabled={
                commandQueue.length >= PLAYER_MAX_COMMANDS ||
                battle.phase !== "PROGRAMMING"
              }
              onClick={() => addToQueue(CommandType.MOVE_FORWARD)}
              className="bg-slate-800 hover:bg-slate-700 p-2 rounded text-[9px] font-bold text-slate-300 flex flex-col items-center gap-1 transition-all active:bg-cyan-900/40" // Increased font size
            >
              <ArrowUp size={18} /> {/* Increased icon size */}
              MOVE
            </button>
            <button
              disabled={
                commandQueue.length >= PLAYER_MAX_COMMANDS ||
                battle.phase !== "PROGRAMMING"
              }
              onClick={() => addToQueue(CommandType.TURN_RIGHT)}
              className="bg-slate-800 hover:bg-slate-700 p-2 rounded text-[9px] font-bold text-slate-300 flex flex-col items-center gap-1 transition-all active:bg-cyan-900/40" // Increased font size
            >
              <RotateCw size={18} /> {/* Increased icon size */}
              RIGHT
            </button>
            <button
              disabled={
                commandQueue.length >= PLAYER_MAX_COMMANDS ||
                battle.phase !== "PROGRAMMING"
              }
              onClick={() => addToQueue(CommandType.STAY)}
              className="bg-slate-800 hover:bg-slate-700 p-2 rounded text-[9px] font-bold text-slate-300 flex flex-col items-center gap-1 transition-all active:bg-cyan-900/40" // Increased font size
            >
              <Circle size={18} /> {/* Increased icon size */}
              STAY
            </button>
          </div>
          <button
            onClick={executeTurn}
            disabled={
              commandQueue.length < PLAYER_MAX_COMMANDS ||
              battle.phase !== "PROGRAMMING" ||
              isGameOver
            }
            className="bg-fuchsia-600 hover:bg-fuchsia-500 disabled:opacity-30 disabled:grayscale text-white font-black py-2 px-6 rounded-md text-xs transition-all transform hover:scale-105 active:scale-95 neon-glow-magenta"
          >
            {battle.phase === "ENVIRONMENT" ? "LOCKED" : "EXECUTE"}
          </button>
        </div>
      </div>
      {battle.phase === "ENVIRONMENT" && (
          <div className="absolute top-0 left-0 w-full h-full bg-slate-900/90 flex items-center justify-center rounded-xl z-10 border border-fuchsia-500/30">
              <div className="text-center animate-pulse">
                  <div className="text-fuchsia-400 font-black tracking-widest uppercase text-sm mb-1">SIGNAL LOCKED</div>
                  <div className="text-slate-500 text-[10px] uppercase">Waiting for other operators to transmit...</div>
              </div>
          </div>
      )}
    </div>
  );
}
