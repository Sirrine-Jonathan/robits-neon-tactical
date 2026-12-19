// src/components/ProgrammingPanel.tsx
import React from "react";
import { Command, CommandType, BattleState } from "../types";
import { fillCommandQueue, PLAYER_MAX_COMMANDS } from "../game/utils";
import {
  Play,
  RotateCcw,
  ArrowUp,
  RotateCw,
  Circle,
} from "lucide-react";

interface ProgrammingPanelProps {
  commandQueue: Command[];
  setCommandQueue: React.Dispatch<React.SetStateAction<Command[]>>;
  executeTurn: () => Promise<void>; // For single player
  battlePhase: BattleState["phase"];
  isGameOver: boolean;
  // Submit moves for multiplayer
  onSubmitMoves?: (moves: Command[]) => Promise<void>; // New prop for multiplayer
  isSubmittingMoves?: boolean; // New prop for multiplayer
  playerMaxCommands?: number; // Optional, use PLAYER_MAX_COMMANDS if not provided
}

const ProgrammingPanel: React.FC<ProgrammingPanelProps> = ({
  commandQueue,
  setCommandQueue,
  executeTurn,
  battlePhase,
  isGameOver,
  onSubmitMoves,
  isSubmittingMoves = false,
  playerMaxCommands = PLAYER_MAX_COMMANDS,
}) => {
  const addToQueue = (type: CommandType) => {
    if (commandQueue.length < playerMaxCommands) {
      setCommandQueue([
        ...commandQueue,
        { id: Math.random().toString(36), type },
      ]);
    }
  };

  const handleSubmit = async () => {
    if (onSubmitMoves) {
      await onSubmitMoves(fillCommandQueue(commandQueue, playerMaxCommands));
    } else {
      await executeTurn(); // For single player
    }
  };

  const isExecuting = battlePhase !== "PROGRAMMING" || isGameOver;
  const canSubmit = commandQueue.length > 0 && !isExecuting && !isSubmittingMoves;

  return (
    <div className="w-full max-w-7xl mt-2 bg-slate-900 border-t border-slate-800 p-3 rounded-t-xl shadow-[0_-10px_20px_rgba(0,0,0,0.5)]">
      <div className="grid grid-cols-1 lg:grid-cols-4 gap-4 items-center">
        {/* Progress / Info */}
        <div className="hidden lg:flex flex-col gap-1">
          <div className="text-[14px] font-black text-fuchsia-500 tracking-tighter uppercase">
            {" "}
            Command Buffer
          </div>
          <div className="text-[12px] text-slate-500 uppercase tracking-widest">
            {" "}
            Protocol: 7-Step Sequence
          </div>
        </div>

        {/* Current Queue */}
        <div className="lg:col-span-2">
          <div className="flex items-center justify-center gap-2 bg-slate-950 p-2 rounded-lg border border-slate-800 overflow-x-auto min-h-[60px]">
            {commandQueue.map((cmd) => (
              <button
                key={cmd.id}
                onClick={() =>
                  setCommandQueue(commandQueue.filter((c) => c.id !== cmd.id))
                }
                className="h-12 w-12 bg-slate-800 hover:bg-rose-900/50 border border-slate-700 hover:border-rose-500 rounded-md flex items-center justify-center text-white transition-all transform active:scale-90 flex-1"
              >
                {cmd.type === CommandType.MOVE_FORWARD && (
                  <ArrowUp size={20} />
                )}
                {cmd.type === CommandType.TURN_LEFT && <RotateCcw size={20} />}
                {cmd.type === CommandType.TURN_RIGHT && (
                  <RotateCw size={20} />
                )}
                {cmd.type === CommandType.STAY && <Circle size={20} />}{" "}
              </button>
            ))}
            {Array.from({
              length: playerMaxCommands - commandQueue.length,
            }).map((_, i) => (
              <div
                key={i}
                className="h-12 w-12 bg-slate-900/20 border border-dashed border-slate-800 rounded-md"
              />
            ))}
          </div>
        </div>

        {/* Action Buttons */}
        <div className="flex gap-2">
          <div className="grid grid-cols-4 gap-1 flex-grow">
            <button
              disabled={commandQueue.length >= playerMaxCommands || isExecuting}
              onClick={() => addToQueue(CommandType.TURN_LEFT)}
              className="bg-slate-800 hover:bg-slate-700 p-2 rounded text-[9px] font-bold text-slate-300 flex flex-col items-center gap-1 transition-all active:bg-cyan-900/40"
            >
              <RotateCcw size={18} /> LEFT
            </button>
            <button
              disabled={commandQueue.length >= playerMaxCommands || isExecuting}
              onClick={() => addToQueue(CommandType.MOVE_FORWARD)}
              className="bg-slate-800 hover:bg-slate-700 p-2 rounded text-[9px] font-bold text-slate-300 flex flex-col items-center gap-1 transition-all active:bg-cyan-900/40"
            >
              <ArrowUp size={18} /> FORWARD
            </button>
            <button
              disabled={commandQueue.length >= playerMaxCommands || isExecuting}
              onClick={() => addToQueue(CommandType.TURN_RIGHT)}
              className="bg-slate-800 hover:bg-slate-700 p-2 rounded text-[9px] font-bold text-slate-300 flex flex-col items-center gap-1 transition-all active:bg-cyan-900/40"
            >
              <RotateCw size={18} /> RIGHT
            </button>
            <button
              disabled={commandQueue.length >= playerMaxCommands || isExecuting}
              onClick={() => addToQueue(CommandType.STAY)}
              className="bg-slate-800 hover:bg-slate-700 p-2 rounded text-[9px] font-bold text-slate-300 flex flex-col items-center gap-1 transition-all active:bg-cyan-900/40"
            >
              <Circle size={18} /> STAY
            </button>
          </div>
          <button
            onClick={handleSubmit}
            disabled={!canSubmit}
            className="bg-fuchsia-600 hover:bg-fuchsia-500 disabled:opacity-30 disabled:grayscale text-white font-black py-2 px-6 rounded-md text-xs transition-all transform hover:scale-105 active:scale-95 neon-glow-magenta"
          >
            {isSubmittingMoves ? "LOCKING..." : "LOCK PROGRAM"}
          </button>
        </div>
      </div>
    </div>
  );
};

export default ProgrammingPanel;
