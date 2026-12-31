import React, { useState, useRef } from "react";
import { BattleState, Position } from "../types";
import { MOVE_ANIMATION_DELAY } from "../game/utils";
import { pushToDataLayer } from "../utils/gtm";
import { playSnapshotSound } from "../game/sounds";
import { accumulateActiveTiles } from "../game/activeTiles";

interface PlaybackOptions {
  currentViewTurn: number;
  onCoinCollect: (pos: Position) => void;
  onCoinLoss?: (pos: Position) => void;
  onHazardEncounter: (type: string, activeId: string) => void;
  onReplayComplete: (finalState: BattleState) => void;
  gameId?: string;
  isTest?: boolean;
}

export const useGamePlayback = (options: PlaybackOptions) => {
  const [isReplaying, setIsReplaying] = useState(false);
  const [isSkipping, setIsSkipping] = useState(false);
  const isReplayingRef = useRef(false);
  const isSkippingRef = useRef(false);

  const [activeReplayId, setActiveReplayId] = useState<string | null>(null);
  const [currentCommandIndex, setCurrentCommandIndex] = useState<number>(-1);
  const [completedPlayerIds, setCompletedPlayerIds] = useState<string[]>([]);
  // Moves each player has finished executing this playback, for the
  // score bar "Move N" next-move labels (all Move 1 at the start,
  // incrementing only after that player's move executes).
  const [executedMoveCounts, setExecutedMoveCounts] = useState<Record<string, number>>({});

  const playTurnExecution = async (
    log: any[],
    finalState: BattleState,
    setBattle: (battle: any) => void,
    playbackOptions: { forceReplay?: boolean } = {}
  ) => {
    // Re-entrancy guard: a second concurrent call (double lock,
    // duplicate effect) must not run a second interleaved loop
    // replaying every sound, animation, and state update twice.
    if (isReplayingRef.current) return;
    isReplayingRef.current = true;
    setIsReplaying(true);

    const alwaysSkipSetting =
      localStorage.getItem("always_skip_playback") === "true";
    // The final turn always replays before a winner is declared,
    // even when auto-skip is on. The player can still press Skip
    // during that replay; auto-skip resumes on later turns/games.
    const finalTurn =
      playbackOptions.forceReplay ||
      [finalState.playerRobot, ...(finalState.enemies ?? [])].some(
        (robot: any) => robot.coins >= (finalState.coinsToWin || 10)
      );
    const alwaysSkip = alwaysSkipSetting && options.currentViewTurn === -1 && !finalTurn;

    setIsSkipping(alwaysSkip);
    isSkippingRef.current = alwaysSkip;

    // Reveal execution-opening board changes (rerolled lightning
    // above all) before the first move snapshot is shown, so the
    // new shock tiles are visible and active throughout playback
    // instead of popping in only with the final state.
    const opening = log[0];
    setBattle((prev: any) => ({
      ...prev!,
      phase: "EXECUTION",
      ...(opening?.hazards ? { hazards: opening.hazards } : {}),
      ...(opening?.walls ? { walls: opening.walls } : {}),
    }));
    setCompletedPlayerIds([]);
    setExecutedMoveCounts({});

    for (let i = 0; i < log.length; i++) {
      const snapshot = log[i];

      const prevActiveId = i > 0 ? log[i - 1].activePlayerId : null;
      if (prevActiveId && prevActiveId !== snapshot.activePlayerId) {
        setCompletedPlayerIds((prev) => [...new Set([...prev, prevActiveId])]);
      }

      setActiveReplayId(snapshot.activePlayerId || null);
      setCurrentCommandIndex(
        snapshot.commandIndex !== undefined ? snapshot.commandIndex : -1
      );

      // Sound & Animation Triggers
      if (
        snapshot.commandType === "COIN" ||
        snapshot.reason.includes("Collect") ||
        snapshot.reason.includes("Spawn Collect") ||
        snapshot.effect?.kind === "COIN_PULL"
      ) {
        const activeRobot = snapshot.robots.find(
          (r: any) => r.id === snapshot.activePlayerId
        );
        if (activeRobot) {
          // Magnet Pull: coins fly in via the COIN_PULL overlay,
          // then the usual received-coin rise plays over the robit.
          options.onCoinCollect(activeRobot.position);
        }
      }

      // Coin loss animation over each robit a mine, laser, or
      // bullet actually took a coin from (shield-blocked hits are
      // in blockedIds, and a hit at 0 coins loses nothing).
      if (
        options.onCoinLoss &&
        ["MINE", "LASER", "BULLET", "SHOOT"].includes(snapshot.effect?.kind) &&
        snapshot.effect.hitIds?.length
      ) {
        const previous = i > 0 ? log[i - 1] : null;
        for (const hitId of snapshot.effect.hitIds) {
          const robot = snapshot.robots.find((r: any) => r.id === hitId);
          const before = previous?.robots?.find((r: any) => r.id === hitId);
          if (robot && (!before || before.coins > robot.coins)) {
            options.onCoinLoss(robot.position);
          }
        }
      }

      // Procedural sound feedback: a unique quiet sound for every
      // hazard, special, and move execution (plus coins), respecting the
      // player's mute/volume settings. Skipped during fast-forward
      // so a skipped turn never machine-guns sounds.
      if (!isSkippingRef.current) {
        playSnapshotSound(snapshot);
      }

      // GTM / Logging
      if (
        [
          "SHOCK",
          "LIGHTNING",
          "CONVEYOR",
          "SLICK",
          "WARP",
          "ROTATOR",
          "MAGNET",
        ].includes(snapshot.commandType)
      ) {
        options.onHazardEncounter(snapshot.commandType, snapshot.activePlayerId);
      }

      // Update local state
      setBattle((prev: any) => {
        if (!prev) return null;
        const updatedPlayerRobot = snapshot.robots.find(
          (r: any) => r.id === prev.playerRobot.id
        );
        const updatedEnemies = prev.enemies.map((e: any) => {
          const sRobot = snapshot.robots.find((r: any) => r.id === e.id);
          return sRobot ? { ...e, ...sRobot } : e;
        });
        return {
          ...prev,
          playerRobot: updatedPlayerRobot
            ? { ...prev.playerRobot, ...updatedPlayerRobot }
            : prev.playerRobot,
          enemies: updatedEnemies,
          coins: snapshot.coins,
          // Snapshot hazards/walls are the board as executed:
          // rerolled lightning, spawner timing, and every other
          // hazard state must match the move being shown.
          hazards: snapshot.hazards ?? prev.hazards ?? [],
          walls: snapshot.walls ?? prev.walls ?? [],
          bullets: snapshot.bullets ?? prev.bullets ?? [],
          mines: snapshot.mines ?? prev.mines ?? [],
          activeEffect: snapshot.effect
            ? { ...snapshot.effect, snapshotIndex: i }
            : null,
          activeTiles: accumulateActiveTiles(log, i),
        };
      });

      if (!isSkippingRef.current) {
        await new Promise((r) =>
          setTimeout(r, options.isTest ? 100 : MOVE_ANIMATION_DELAY)
        );
      }
      // This snapshot's move has now executed for its player.
      if (snapshot.activePlayerId && snapshot.commandIndex !== undefined) {
        setExecutedMoveCounts((prev) => ({
          ...prev,
          [snapshot.activePlayerId]: Math.max(
            prev[snapshot.activePlayerId] ?? 0,
            snapshot.commandIndex + 1
          ),
        }));
      }
    }

    setIsReplaying(false);
    isReplayingRef.current = false;
    setIsSkipping(false);
    isSkippingRef.current = false;
    setActiveReplayId(null);
    setCurrentCommandIndex(-1);
    setCompletedPlayerIds([]);

    options.onReplayComplete({ ...finalState, activeEffect: null, activeTiles: [] });
  };

  return {
    isReplaying,
    isSkipping,
    setIsSkipping: (val: boolean) => {
      setIsSkipping(val);
      isSkippingRef.current = val;
    },
    isReplayingRef,
    activeReplayId,
    currentCommandIndex,
    completedPlayerIds,
    executedMoveCounts,
    playTurnExecution,
  };
};
