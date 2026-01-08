import React from "react";
import { BattleState } from "../../types";

interface LogProps {
  battle: BattleState;
  executionLog?: any[];
  history?: any[];
}

export function Log({ battle, executionLog, history }: LogProps) {
  // We want to show a history of turns and the moves made by players.
  // Format:
  // Turn 1
  // Player A: MOVE, TURN_RIGHT...
  // Player B: MOVE...

  return (
    <div className="space-y-3 h-full flex flex-col">
      <div className="flex items-center justify-between border-b border-slate-800/50 pb-1 mb-1">
        <span className="text-[10px] font-black text-slate-500 uppercase tracking-widest">Signal History</span>
        <span className="text-[10px] font-bold text-cyan-500 uppercase">Archive</span>
      </div>
      
      <div className="flex-grow overflow-y-auto space-y-4 pr-1 scrollbar-thin scrollbar-thumb-slate-800">
        {history && history.length > 0 ? (
          history
            .filter((h, index, self) => index === self.findIndex((t) => t.turnNumber === h.turnNumber))
            .map((turn) => (
            <div key={turn.turnNumber} className="space-y-1">
              <div className="text-[10px] font-black text-cyan-400/70 border-b border-slate-800/30 pb-0.5 uppercase tracking-tighter">
                Turn {turn.turnNumber}
              </div>
              {turn.movesData && turn.movesData.map((playerMove: any) => (
                <div key={playerMove.playerId} className="text-[9px] leading-tight">
                    <span className="font-bold text-slate-300">{playerMove.name}: </span>
                    <span className="text-slate-500 uppercase font-mono">
                        {playerMove.moves.map((m: any) => m.type.replace('MOVE_FORWARD', 'MOVE').replace('TURN_', '')).join(', ')}
                    </span>
                </div>
              ))}
            </div>
          ))
        ) : (
          <div className="text-[10px] text-slate-600 italic">
            Waiting for tactical data...
          </div>
        )}
      </div>
    </div>
  );
}
