import { ArrowUp, Circle, RotateCcw, RotateCw } from "lucide-react";
import { CommandType } from "../types";
import { PLAYER_MAX_COMMANDS } from "../game/utils";

export function ProgramCommands({
  commandQueue,
  setCommandQueue,
  addToQueue,
  executeTurn,
  battle,
  isGameOver,
  lockedMoves,
  isMultiplayer,
  isPending,
  previewResult,
  showPreview = false,
}) {
  const displayQueue = lockedMoves || commandQueue;
  const isLocked = (isMultiplayer && (!!lockedMoves || battle.phase === "ENVIRONMENT")) || isPending;

  // On mobile, we hide the planning panel during execution to give more room for the board animations
  // We also hide it when isPending is true to start the animation immediately
  const isExecuting =
    battle.phase === "EXECUTION" ||
    battle.phase === "ENVIRONMENT" ||
    battle.phase === "WAITING" ||
    isPending;

  return (
    <div 
      className={`w-full max-w-7xl transition-all duration-500 ease-in-out flex-shrink-0
        ${isExecuting 
          ? "max-h-0 opacity-0 mt-0 pointer-events-none overflow-hidden md:max-h-none md:opacity-100 md:mt-2 md:pointer-events-auto md:overflow-visible" 
          : "max-h-[500px] opacity-100 mt-2 overflow-hidden md:max-h-none md:overflow-visible"
        }
      `}
    >
      <div className="bg-slate-900 border-t border-slate-800 p-3 rounded-t-xl shadow-[0_-10px_20px_rgba(0,0,0,0.5)] relative">
        <div className="flex justify-between items-center mb-2 px-1">
          <div className="text-[10px] font-black text-cyan-400 uppercase tracking-[0.2em] flex items-center gap-2">
            {isLocked && (
              <span className="text-fuchsia-500 animate-pulse">{isPending ? "INITIALIZING..." : "COMMANDS LOCKED //"}</span>
            )}
            Tactical Planning: Turn {battle.turnCount}
          </div>
          {!isLocked && commandQueue.length > 0 && battle.phase === "PROGRAMMING" && (
            <button
              onClick={() => setCommandQueue([])}
              className="text-[9px] font-black text-rose-500 hover:text-rose-400 transition-colors uppercase tracking-widest flex items-center gap-1 group"
            >
              <div className="w-1.5 h-1.5 rounded-full bg-rose-500 group-hover:animate-ping" />
              Clear Buffer
            </button>
          )}
        </div>

        {showPreview && (
          <details open className="mt-2 rounded border border-cyan-900/50 bg-slate-950/70 p-2 text-[10px]">
            <summary className="cursor-pointer font-bold uppercase tracking-widest text-cyan-400">
              Preview planned commands
            </summary>
            {previewResult ? (
              <>
                <p className="mt-2 text-slate-400">
                  Best-effort projection using only your queued commands. Other robots’ actions,
                  multiplayer order, and random hazard outcomes may change this result.
                </p>
                <p className="mt-1 text-slate-300">
                  Projected position: [{previewResult.finalState.playerRobot.position.x},
                  {previewResult.finalState.playerRobot.position.y}] · Coins:{" "}
                  {previewResult.finalState.playerRobot.coins}
                </p>
                <p className="mt-1 text-slate-400">
                  Coins remaining on board:{" "}
                  {previewResult.finalState.coins.length
                    ? previewResult.finalState.coins
                        .map((coin: any) => `[${coin.x},${coin.y}]`)
                        .join(", ")
                    : "none"}
                </p>
                <div className="mt-2 space-y-1">
                  {previewResult.snapshots
                    .filter(
                      (event: any) =>
                        event.reason !== "INITIAL" &&
                        (event.activePlayerId === battle.playerRobot.id ||
                          event.commandType === "SPAWN")
                    )
                    .map((event: any, index: number) => {
                      const robot = event.robots.find(
                        (item: any) => item.id === battle.playerRobot.id
                      );
                      return (
                        <div key={`${index}-${event.reason}`} className="text-slate-400">
                          <span className="text-slate-500">
                            {event.phase?.replaceAll("_", " ") || "SIMULATION"}:{" "}
                          </span>
                          {event.reason}
                          {robot
                            ? ` → [${robot.position.x},${robot.position.y}]`
                            : ""}
                        </div>
                      );
                    })}
                </div>
              </>
            ) : (
              <p className="mt-2 text-slate-400">Queue commands to preview their projected outcome.</p>
            )}
          </details>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 items-center">
          {/* Current Queue */}
          <div className="lg:col-span-2 relative">
            <div className={`flex items-stretch justify-center gap-2 bg-slate-950 p-2 rounded-lg border border-slate-800 overflow-x-auto min-h-[64px] ${isLocked ? "opacity-80" : ""}`}>
              {displayQueue.map((cmd) => (
                <button
                  key={cmd.id}
                  disabled={isLocked}
                  onClick={() =>
                    !isLocked && setCommandQueue(commandQueue.filter((c) => c.id !== cmd.id))
                  }
                  className={`flex-1 min-h-full flex-shrink-0 border rounded-md flex items-center justify-center text-white transition-all transform ${isLocked ? "bg-slate-900 border-slate-800 cursor-default" : "bg-slate-800 hover:bg-rose-900/50 border-slate-700 hover:border-rose-500 active:scale-90"}`}
                >
                  {cmd.type === CommandType.MOVE_FORWARD && <ArrowUp size={20} />}
                  {cmd.type === CommandType.TURN_LEFT && <RotateCcw size={20} />}
                  {cmd.type === CommandType.TURN_RIGHT && <RotateCw size={20} />}
                  {cmd.type === CommandType.STAY && <Circle size={20} />}
                </button>
              ))}
              {Array.from({
                length: PLAYER_MAX_COMMANDS - displayQueue.length,
              }).map((_, i) => (
                <div
                  key={i}
                  className="flex-1 flex-shrink-0 bg-slate-900/20 border border-dashed border-slate-800 rounded-md"
                />
              ))}
            </div>
            {isLocked && (
               <div className="absolute inset-0 pointer-events-none z-20 bg-[#2a0f0f]/50 rounded-lg overflow-hidden" />
            )}
          </div>

          {/* Action Buttons */}
          <div className="flex flex-col gap-2 relative lg:flex-row">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-1 flex-grow">
              <button
                disabled={
                  isLocked ||
                  commandQueue.length >= PLAYER_MAX_COMMANDS ||
                  battle.phase !== "PROGRAMMING"
                }
                onClick={() => addToQueue(CommandType.TURN_LEFT)}
                className="bg-slate-800 hover:bg-slate-700 disabled:opacity-30 p-2 rounded text-[9px] font-bold text-slate-300 flex flex-col items-center gap-1 transition-all active:bg-cyan-900/40" 
              >
                <RotateCcw size={18} /> 
                LEFT
              </button>
              <button
                disabled={
                  isLocked ||
                  commandQueue.length >= PLAYER_MAX_COMMANDS ||
                  battle.phase !== "PROGRAMMING"
                }
                onClick={() => addToQueue(CommandType.MOVE_FORWARD)}
                className="bg-slate-800 hover:bg-slate-700 disabled:opacity-30 p-2 rounded text-[9px] font-bold text-slate-300 flex flex-col items-center gap-1 transition-all active:bg-cyan-900/40" 
              >
                <ArrowUp size={18} /> 
                MOVE
              </button>
              <button
                disabled={
                  isLocked ||
                  commandQueue.length >= PLAYER_MAX_COMMANDS ||
                  battle.phase !== "PROGRAMMING"
                }
                onClick={() => addToQueue(CommandType.TURN_RIGHT)}
                className="bg-slate-800 hover:bg-slate-700 disabled:opacity-30 p-2 rounded text-[9px] font-bold text-slate-300 flex flex-col items-center gap-1 transition-all active:bg-cyan-900/40" 
              >
                <RotateCw size={18} /> 
                RIGHT
              </button>
              <button
                disabled={
                  isLocked ||
                  commandQueue.length >= PLAYER_MAX_COMMANDS ||
                  battle.phase !== "PROGRAMMING"
                }
                onClick={() => addToQueue(CommandType.STAY)}
                className="bg-slate-800 hover:bg-slate-700 disabled:opacity-30 p-2 rounded text-[9px] font-bold text-slate-300 flex flex-col items-center gap-1 transition-all active:bg-cyan-900/40" 
              >
                <Circle size={18} /> 
                STAY
              </button>
            </div>
            <button
              onClick={executeTurn}
              disabled={
                isLocked ||
                commandQueue.length === 0 ||
                battle.phase !== "PROGRAMMING" ||
                isGameOver
              }
              className="w-full lg:w-auto bg-fuchsia-600 hover:bg-fuchsia-500 disabled:opacity-30 disabled:grayscale text-white font-black py-2 px-6 rounded-md text-xs transition-all transform hover:scale-105 active:scale-95 neon-glow-magenta"
            >
              {isPending ? "PROCESSING..." : (isLocked ? "LOCKED" : "EXECUTE")}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}