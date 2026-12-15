import React from "react";
import { BattleState } from "../types";

const phaseNames: Record<string, string> = {
  EXECUTION_OPENING: "Execution opening",
  ROBOT_COMMANDS: "Robot commands",
  ON_MOVE: "On move",
  AFTER_ROBOT_COMMAND: "After robot command",
  AFTER_ROBOT_SEQUENCE: "After robot sequence",
  GLOBAL_TURN_END: "Global turn-end",
};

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
    <div className="space-y-3">
      <div className="flex items-center justify-between border-b border-slate-800/50 pb-1 mb-1">
        <span className="text-[10px] font-black text-slate-500 uppercase tracking-widest">Signal History</span>
        <span className="text-[10px] font-bold text-cyan-500 uppercase">Archive</span>
      </div>
      
      <div className="space-y-4 pr-1">
        {history && history.length > 0 ? (
          history
            .filter((h, index, self) => index === self.findIndex((t) => t.turnNumber === h.turnNumber))
          .map((turn) => {
            const events =
              turn.executionLog
                ?.map((event: any, index: number) => ({
                  event,
                  previous: turn.executionLog[index - 1],
                }))
                .filter(({ event }: any) => event.reason !== "INITIAL") || [];
            return (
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
              {events.length > 0 && (
                <div className="mt-2 space-y-1 border-t border-slate-800/50 pt-1">
                  <div className="text-[9px] font-bold text-fuchsia-400 uppercase tracking-wider">
                    Resolution events
                  </div>
                  {events.map(({ event, previous }: any, index: number) => {
                      const robot = event.robots?.find(
                        (r: any) => r.id === event.activePlayerId
                      );
                      const previousRobot = previous?.robots?.find(
                        (r: any) => r.id === event.activePlayerId
                      );
                      const moved =
                        robot &&
                        previousRobot &&
                        (robot.position.x !== previousRobot.position.x ||
                          robot.position.y !== previousRobot.position.y);
                      const facingChanged =
                        robot &&
                        previousRobot &&
                        robot.facing !== previousRobot.facing;
                      const direction = (facing: number) =>
                        ["North", "East", "South", "West"][facing] ?? "Unknown";
                      const phase =
                        phaseNames[event.phase] ||
                        (event.commandType === "SPAWN"
                          ? phaseNames.EXECUTION_OPENING
                          : event.commandType === "MAGNET"
                            ? phaseNames.AFTER_ROBOT_SEQUENCE
                            : event.reason?.startsWith("Environment:")
                              ? phaseNames.GLOBAL_TURN_END
                              : ["CONVEYOR", "SLICK", "WARP", "SHOCK"].includes(
                                    event.commandType
                                  ) || event.reason?.startsWith("Instant Rotate")
                                ? phaseNames.ON_MOVE
                                : ["PUSHER", "SCRAMBLER"].includes(event.commandType)
                              ? phaseNames.GLOBAL_TURN_END
                              : "Simulation");
                      const coinLocations =
                        event.commandType === "SPAWN" && event.coins?.length
                          ? ` Coins now at ${event.coins
                              .map((coin: any) => `[${coin.x},${coin.y}]`)
                              .join(", ")}.`
                          : "";
                      const stateChange = robot
                        ? moved
                          ? ` · [${previousRobot.position.x},${previousRobot.position.y}] → [${robot.position.x},${robot.position.y}]`
                          : ` · at [${robot.position.x},${robot.position.y}]`
                        : "";
                      const facingChange = facingChanged
                        ? ` · facing ${direction(previousRobot.facing)} → ${direction(robot.facing)}`
                        : "";
                      return (
                        <div
                          key={`${index}-${event.reason}`}
                          className="text-[9px] leading-snug text-slate-400"
                        >
                          <span className="text-slate-500">{phase}: </span>
                          <span className="text-slate-300">
                            {robot ? `${robot.name}: ` : ""}
                            {event.reason}
                            {stateChange}
                            {facingChange}
                            {coinLocations}
                          </span>
                        </div>
                      );
                    })}
                </div>
              )}
            </div>
              );
            })
        ) : (
          <div className="text-[10px] text-slate-600 italic">
            Waiting for tactical data...
          </div>
        )}
      </div>
    </div>
  );
}
