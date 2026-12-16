import React, { useState, useRef } from "react";
import { BattleState, Position } from "../types";
import { MOVE_ANIMATION_DELAY } from "../game/utils";
import { pushToDataLayer } from "../utils/gtm";
import { playEffectSound } from "../game/sounds";

interface PlaybackOptions {
  currentViewTurn: number;
  onCoinCollect: (pos: Position) => void;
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
    setBattle: (battle: any) => void
  ) => {
    isReplayingRef.current = true;
    setIsReplaying(true);

    const alwaysSkipSetting =
      localStorage.getItem("always_skip_playback") === "true";
    const alwaysSkip = alwaysSkipSetting && options.currentViewTurn === -1;

    setIsSkipping(alwaysSkip);
    isSkippingRef.current = alwaysSkip;

    setBattle((prev: any) => ({ ...prev!, phase: "EXECUTION" }));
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
        snapshot.reason.includes("Spawn Collect")
      ) {
        const activeRobot = snapshot.robots.find(
          (r: any) => r.id === snapshot.activePlayerId
        );
        if (activeRobot) {
          options.onCoinCollect(activeRobot.position);
        }
      }

      // Special-move sound feedback (skipped during fast-forward).
      if (!isSkippingRef.current && snapshot.effect) {
        const kind = snapshot.effect.kind;
        const hit = (snapshot.effect.hitIds?.length ?? 0) > 0;
        if (kind === "LASER") playEffectSound("laser");
        else if (kind === "BULLET" && hit) playEffectSound("bulletHit");
        else if (kind === "MINE" && hit) playEffectSound("mineHit");
        else if (kind === "BLAST") playEffectSound("blast");
      }

      // GTM / Logging
      if (
        [
          "SHOCK",
          "CONVEYOR",
          "SLICK",
          "WARP",
          "ROTATOR",
          "PUSHER",
          "MAGNET",
          "SCRAMBLER",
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
          bullets: snapshot.bullets ?? prev.bullets ?? [],
          mines: snapshot.mines ?? prev.mines ?? [],
          activeEffect: snapshot.effect
            ? { ...snapshot.effect, snapshotIndex: i }
            : null,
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

    options.onReplayComplete({ ...finalState, activeEffect: null });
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
