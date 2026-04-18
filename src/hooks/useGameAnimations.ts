import React, { useState, useEffect } from "react";
import {
  RobotState,
  BattleState,
} from "../../types";
import {
  getColorHex,
} from "../../constants";
import { toast } from "sonner";

const getContrastingTextColor = (hexcolor: string) => {
  if (hexcolor.startsWith("#")) {
    hexcolor = hexcolor.slice(1);
  }
  if (hexcolor.length === 3) {
    hexcolor = hexcolor
      .split("")
      .map(function (hex) {
        return hex + hex;
      })
      .join("");
  }
  const r = parseInt(hexcolor.substring(0, 2), 16);
  const g = parseInt(hexcolor.substring(2, 4), 16);
  const b = parseInt(hexcolor.substring(4, 6), 16);
  const yiq = (r * 299 + g * 587 + b * 114) / 1000;
  return yiq >= 128 ? "#000000" : "#FFFFFF";
};

export const useGameAnimations = (battle: BattleState | null) => {
  // Track cumulative degrees for smooth visual rotations
  const [robotVisualDegrees, setRobotVisualDegrees] = useState<Record<string, number>>({});

  // Helper to calculate the shortest rotation to a new facing
  const updateVisualDegrees = (robotId: string, newFacing: number) => {
    setRobotVisualDegrees((prev) => {
      const currentDeg = prev[robotId] || 0;
      const currentFacing = (((currentDeg % 360) + 360) % 360) / 90;
      let diff = newFacing - currentFacing;
      if (diff > 2) diff -= 4;
      if (diff < -2) diff += 4;
      return { ...prev, [robotId]: currentDeg + diff * 90 };
    });
  };

  // Watch for state changes to trigger visual rotations
  useEffect(() => {
    if (battle) {
      [battle.playerRobot, ...battle.enemies].forEach((r) => {
        const currentDeg = robotVisualDegrees[r.id] || 0;
        const currentFacing = (((currentDeg % 360) + 360) % 360) / 90;
        if (r.facing !== currentFacing) {
          updateVisualDegrees(r.id, r.facing);
        }
      });
    }
  }, [battle]);

  return {
    robotVisualDegrees,
    getContrastingTextColor,
  };
};

export const usePlayerLockNotifications = (
  isMultiplayer: boolean | undefined,
  playerLockStatus: any[] | undefined,
  serverBattle: BattleState | null
) => {
  const prevLockStatusRef = React.useRef<any[]>([]);

  useEffect(() => {
    if (
      isMultiplayer &&
      playerLockStatus &&
      playerLockStatus.length > prevLockStatusRef.current.length
    ) {
      const newLocks = playerLockStatus.filter(
        (p) =>
          !prevLockStatusRef.current.some(
            (prev) => prev.playerId === p.playerId
          )
      );
      newLocks.forEach((lock) => {
        if (serverBattle) {
          const player = [
            serverBattle.playerRobot,
            ...serverBattle.enemies,
          ].find((r) => r.id === lock.playerId);
          if (player && player.id !== serverBattle.playerRobot.id) {
            const bgColor = getColorHex(player.color);
            const textColor = getContrastingTextColor(bgColor);
            toast(`${player.name} locked their moves.`, {
              style: {
                backgroundColor: bgColor,
                color: textColor,
                border: "1px solid " + textColor,
              },
            });
          }
        }
      });
    }
    prevLockStatusRef.current = playerLockStatus || [];
  }, [playerLockStatus, serverBattle, isMultiplayer]);
};
