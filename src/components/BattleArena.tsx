import React, { useState, startTransition } from "react";
import BoardSummary from './BoardSummary';
import { useNavigate } from "react-router-dom";
import {
  Team,
  Direction,
  CommandType,
  Command,
  RobotState,
  BattleState,
  Position,
  Hazard,
} from "../types";
import {
  GRID_SIZE,
  DIRECTIONS,
  isSamePos,
  PLAYER_MAX_COMMANDS,
  COINS_TO_WIN,
  MOVE_ANIMATION_DELAY,
  getColorHex,
  API_BASE_URL,
  fillCommandQueue,
  coinLabel,
} from "../game/utils";
import { getEnemyMove } from "../../services/geminiService";
import {
  User,
  Cpu,
  Zap,
  Logs,
  LogOut,
  X,
  Volume2,
  VolumeX,
  Menu,
  Users,
  ListOrdered,
  Info,
  Lock,
  LockOpen,
  Palette,
  ZoomIn,
  ZoomOut,
  Maximize,
  LocateFixed,
} from "lucide-react";
import { useAuth } from "../contexts/AuthContext";
import { toast } from "sonner";
import ScoreDisplay from "./ScoreDisplay";
import ChallengeButton from "./ChallengeButton";
import PlayerCard from "./PlayerCard";
import { getLocalPatternStyle, getLocalPresetPattern, getLocalRobotShape } from "../profile/presetStorage";
import { getBotProfile } from "../game/bots";
import { Log } from "./Log";
import { ActiveProgramBar, CardsPanelContent, LockProgramButton, PlayingCardsFan, ProgramPanelContent, deriveProgramState } from "./ProgramCommands";
import { DESKTOP_PANEL_ORDER, DESKTOP_RAIL_QUERY, desktopRailMatches, nextArenaPanel, type ArenaPanelId } from "./desktopRail";
import { FieldStatus } from "./FieldStatus";
import { BattleStatus } from "./BattleStatus";
import { Accordion } from "./common/Accordion.tsx";
import { HazardIntelContent } from "./HazardIntelContent";
import { ThemePicker } from "./ThemePicker";
import AdOverlay from "./AdOverlay";
import { executeTurn as simExecuteTurn } from "../game/rules";
import { normalizeSpecialMoves, commandLimitFor, specialMovesLabel } from "../game/specials";
import { cardHandLabel, cleanHand, isCardCommand, normalizeCardHandSize } from "../game/cards";
import { useGamePlayback } from "../hooks/useGamePlayback";
import { parsePendingPlayback, pendingPlaybackAction, serializePendingPlayback } from "../game/pendingPlayback";
import { pushToDataLayer } from "../utils/gtm";
import GameBoard, { type BoardControls } from "./game/GameBoard";
import PostGameSurveyModal from "./PostGameSurveyModal.tsx";
import FeedbackButton from "./FeedbackButton.tsx";
import Modal from "./common/Modal";
import { buildRoundEvents, selectBotSpeaker, personalityForBot, botSpeechDurationMs } from "../game/botSpeech";
import { generateBotLine, isBotSpeechEnabled } from "../services/botSpeechModel";
import { TUTORIAL_BOT_PROGRAMS } from "../game/tutorial";
import { TutorialOverlay, TUTORIAL_STEPS, parseTutorialStep, type TutorialQueueItem } from "./TutorialOverlay";
import { bucketSeconds, hazardOutcomeProps, programCompositionProps, track as analyticsTrack, trackOncePerPageLoad } from "../analytics";
import { safeStorage } from "../portalMode";
import { battleForViewer, executionLogForViewer } from "../game/mineVisibility";
import { SOUND_SETTINGS_EVENT, setSoundMuted, soundMuted } from "../game/sounds";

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

// --- Battle Arena Component ---
const BattleArena: React.FC<{
  onQuit: () => void;
  battle: BattleState;
  setBattle: (
    val: BattleState | ((prev: BattleState | null) => BattleState | null)
  ) => void;
  isMultiplayer?: boolean;
  gameId?: string;
  executionLog?: any[];
  gameStatus?: string;
  onStartGame?: () => void;
  history?: any[];
  hasLockedMoves?: boolean;
  lockedMoves?: Command[];
  lockedCardTrashId?: string | null;
  playerLockStatus?: any[];
  gameName?: string | null;
  shareId?: string | null;
  numericGameId?: number | null;
  onReset?: () => void;
  onTerminate?: () => void;
  /** Tutorial step from the query param; null when not in the tutorial. */
  tutorialStep?: number | null;
  onTutorialClose?: () => void;
  /** Arcade challenge: score to beat and who set it. */
  challengeTarget?: { score: number; challengerName: string } | null;
  /** This match came from a challenge link (reshare analytics). */
  challengeReshared?: boolean;
  /** Multiplayer final turn finished replaying; safe to declare winner. */
  onFinalReplayComplete?: () => void;
  /** Portal embed: no feedback/challenge/survey/ad chrome, no analytics. */
  portalMode?: boolean;
  /** Local arcade: persist locked program + playback for refresh recovery. */
  playbackStorageKey?: string;
}> = ({
  onQuit,
  battle: serverBattle,
  setBattle: setServerBattle,
  isMultiplayer,
  gameId,
  executionLog,
  gameStatus,
  onStartGame,
  history,
  hasLockedMoves,
  lockedMoves,
  lockedCardTrashId,
  playerLockStatus,
  gameName,
  shareId,
  numericGameId,
  onReset,
  onTerminate,
  tutorialStep,
  onTutorialClose,
  challengeTarget,
  challengeReshared,
  onFinalReplayComplete,
  portalMode = false,
  playbackStorageKey,
}) => {
  const track = (...args: Parameters<typeof analyticsTrack>) => {
    if (!portalMode) analyticsTrack(...args);
  };
  const { token, logout, user, isAuthenticated } = useAuth();
  const navigate = useNavigate();

  const [showMobileIntel, setShowMobileIntel] = useState(false);
  const [showGameInfo, setShowGameInfo] = useState(false);
  // Polytopia-style layout: the active program slots sit full
  // width at the top, the board fills the height between, and
  // four circle buttons
  // at the bottom (Settings, Players, Program, Cards) each open
  // their own panel. All four stay visible over an open panel:
  // the active circle becomes a red X in the same spot and
  // closes its panel, the other three switch panels. Panels
  // open only from their circle button and
  // close on lock-in, so playback gets the full board.
  type ArenaPanel = ArenaPanelId;
  // Desktop Tabbed Rail (Figma mock B): at >=1100px the board is
  // flush left and a right rail holds registers, pill tabs, and
  // the pinned lock button. Below that, exactly the mobile
  // layout: floating registers, circle buttons, lower sheets.
  const [isDesktop, setIsDesktop] = useState<boolean>(() => desktopRailMatches());
  React.useEffect(() => {
    if (typeof window.matchMedia !== "function") return;
    const query = window.matchMedia(DESKTOP_RAIL_QUERY);
    const sync = () => setIsDesktop(query.matches);
    sync();
    query.addEventListener?.("change", sync);
    return () => query.removeEventListener?.("change", sync);
  }, []);
  const [activePanel, setActivePanel] = useState<ArenaPanel | null>(() => {
    // Tutorial board-inspection steps need the board; command
    // steps need the Program panel/tab.
    if (tutorialStep !== null && tutorialStep !== undefined) {
      const step = TUTORIAL_STEPS[tutorialStep];
      if (step?.panel !== undefined && step.panel !== null) {
        // Desktop pins players above the registers; there is no
        // Players tab to select for the tutorial players step.
        return desktopRailMatches() && step.panel === "players" ? "program" : step.panel;
      }
      const target = step?.target ?? "";
      if (target.startsWith("cmd-") || target === "lock-program") return "program";
      // On desktop a tab is always selected; the board stays
      // fully visible beside the rail either way.
      return desktopRailMatches() ? "program" : null;
    }
    // Desktop rail always has a selected tab; mobile starts on
    // the board with panels closed.
    if (desktopRailMatches()) return "program";
    if (gameStatus === "completed" || serverBattle?.phase !== "PROGRAMMING") return null;
    return null;
  });
  const circleButtonRefs = React.useRef<Partial<Record<ArenaPanel, HTMLButtonElement | null>>>({});
  // Panel open/close animates; switching directly between panels
  // (toggle) is instant. closingPanel stays mounted for the
  // close animation only.
  const [closingPanel, setClosingPanel] = useState<ArenaPanel | null>(null);
  const [panelInstant, setPanelInstant] = useState(false);
  const closeTimerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const closePanel = React.useCallback(() => {
    setActivePanel((current) => {
      if (current) {
        circleButtonRefs.current[current]?.focus();
        setClosingPanel(current);
        if (closeTimerRef.current) clearTimeout(closeTimerRef.current);
        const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
        closeTimerRef.current = setTimeout(() => setClosingPanel(null), reduced ? 0 : 230);
      }
      return null;
    });
  }, []);
  // Game page only: no page scroll or page pinch zoom. The
  // board owns pinch/pan; panels keep their own vertical scroll.
  React.useEffect(() => {
    const meta = document.querySelector<HTMLMetaElement>('meta[name="viewport"]');
    const previousViewport = meta?.getAttribute("content");
    meta?.setAttribute(
      "content",
      "width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no, viewport-fit=cover"
    );
    document.documentElement.classList.add("game-page-locked");
    document.body.classList.add("game-page-locked");
    const preventGesture = (event: Event) => event.preventDefault();
    const preventCtrlWheel = (event: WheelEvent) => {
      if (event.ctrlKey) event.preventDefault();
    };
    document.addEventListener("gesturestart", preventGesture);
    document.addEventListener("gesturechange", preventGesture);
    document.addEventListener("gestureend", preventGesture);
    document.addEventListener("wheel", preventCtrlWheel, { passive: false });
    return () => {
      if (meta && previousViewport) meta.setAttribute("content", previousViewport);
      document.documentElement.classList.remove("game-page-locked");
      document.body.classList.remove("game-page-locked");
      document.removeEventListener("gesturestart", preventGesture);
      document.removeEventListener("gesturechange", preventGesture);
      document.removeEventListener("gestureend", preventGesture);
      document.removeEventListener("wheel", preventCtrlWheel);
    };
  }, []);
  React.useEffect(() => {
    if (!activePanel || isDesktop) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") closePanel();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [activePanel, closePanel, isDesktop]);
  // Crossing into desktop width always selects a rail tab;
  // crossing back keeps that panel open as a sheet.
  React.useEffect(() => {
    if (isDesktop && (!activePanel || activePanel === "players")) {
      setClosingPanel(null);
      setActivePanel("program");
    }
  }, [isDesktop, activePanel]);
  // Cards badge is an unseen indicator, not a count: it shows
  // "New" while any card in hand has not been seen, and clears
  // as soon as the Cards panel is viewed.
  const seenCardsStorageKey = `robits_seen_cards:${gameId || "arcade"}:${serverBattle?.playerRobot?.id || "player"}`;
  const [seenCardIds, setSeenCardIds] = useState<string[]>(() => {
    try {
      const parsed = JSON.parse(safeStorage.getItem(seenCardsStorageKey) || "[]");
      return Array.isArray(parsed) ? parsed.filter((id) => typeof id === "string") : [];
    } catch { return []; }
  });
  const currentHandIdsRef = React.useRef<string[]>([]);
  React.useEffect(() => {
    if (activePanel !== "cards") return;
    const handIds = currentHandIdsRef.current;
    if (!handIds.length) return;
    setSeenCardIds((seen) => {
      const next = [...new Set([...seen, ...handIds])].slice(-100);
      try { safeStorage.setItem(seenCardsStorageKey, JSON.stringify(next)); } catch { /* best-effort */ }
      return next;
    });
  }, [activePanel, seenCardsStorageKey]);
  const [activeTile, setActiveTile] = useState<Position | null>(null);
  const [centerRequest, setCenterRequest] = useState<{ position: Position; nonce: number } | null>(null);
  const [isAlwaysSkip, setIsAlwaysSkip] = useState(() => {
    const stored = safeStorage.getItem("always_skip_playback");
    if (stored !== null) return stored === "true";
    // Respect prefers-reduced-motion: skip playback animation by default.
    return window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
  });
  const [isMuted, setIsMuted] = useState<boolean>(() => soundMuted());
  // Stay in sync if mute changes in Profile settings or another tab
  // while the arena is mounted.
  React.useEffect(() => {
    const sync = () => setIsMuted(soundMuted());
    window.addEventListener(SOUND_SETTINGS_EVENT, sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener(SOUND_SETTINGS_EVENT, sync);
      window.removeEventListener("storage", sync);
    };
  }, []);
  const [currentViewTurn, setCurrentViewTurn] = useState<number>(-1);
  const [showAd, setShowAd] = useState(false);
  const lastAdTurnRef = React.useRef<number>(0);
  const [showSurvey, setShowSurvey] = useState(false);
  const [isPending, startTransitionHook] = React.useTransition();
  // Synchronous execution guard: arcade bot planning is async and
  // the phase stays PROGRAMMING until playback, so without this a
  // double click/tap on Lock ran two concurrent executions --
  // every sound and animation twice, interleaved state.
  const executingRef = React.useRef(false);
  const [isExecuting, setIsExecuting] = useState(false);
  const boardControlsRef = React.useRef<BoardControls | null>(null);
  const [boardControlsReady, setBoardControlsReady] = useState(false);
  const handleBoardControlsReady = React.useCallback((controls: BoardControls | null) => {
    boardControlsRef.current = controls;
    setBoardControlsReady(!!controls);
  }, []);

  const [battle, setBattle] = useState<BattleState>(serverBattle);
  // Arcade rules run locally, so the authoritative battle (every
  // hidden mine) lives only in this ref. Everything rendered,
  // logged, or handed to the parent is filtered to the player's
  // own mines; bots plan from their own mines only.
  const authoritativeBattleRef = React.useRef<BattleState>(serverBattle);
  // Robot appearance source of truth: signed in, the database
  // (multiplayer battle fields, else the auth-sync copy) wins
  // over any stale device copy, arcade included. Signed out,
  // the device copy is the only copy. Pre-migration databases
  // (appearanceAvailable=false) also keep the device copy.
  const signedIn = isAuthenticated && !!user;
  const dbAppearance = signedIn && user.appearanceAvailable !== false ? user : null;
  const localPreset = getLocalPresetPattern(signedIn ? user.username : null);
  const localShape = getLocalRobotShape(signedIn ? user.username : null);
  const localStyle = getLocalPatternStyle(signedIn ? user.username : null);
  const displayBattle: BattleState = battle.playerRobot
    ? {
        ...battle,
        // Arcade bots vary robot shape but stay Solid (no pattern).
        enemies: battle.enemies.map((enemy) => {
          const bot = enemy.id.startsWith("bot-") ? getBotProfile(enemy.name) : null;
          return bot
            ? { ...enemy, robotShape: bot.robotShape, patternPreset: bot.patternPreset, patternBg: bot.patternBg, patternFg: bot.patternFg, patternScale: bot.patternScale }
            : enemy;
        }),
        playerRobot: {
          ...battle.playerRobot,
          patternPreset:
            battle.playerRobot.patternPreset ??
            (dbAppearance ? dbAppearance.patternPreset ?? null : localPreset),
          patternScale:
            battle.playerRobot.patternScale ??
            (dbAppearance ? dbAppearance.patternScale ?? null : localStyle.patternScale),
          patternBg:
            battle.playerRobot.patternBg ??
            (dbAppearance ? dbAppearance.patternBg ?? null : localStyle.patternBg),
          patternFg:
            battle.playerRobot.patternFg ??
            (dbAppearance ? dbAppearance.patternFg ?? null : localStyle.patternFg),
          robotShape:
            battle.playerRobot.robotShape ??
            (dbAppearance ? dbAppearance.robotShape ?? null : localShape),
        },
      }
    : battle;
  const [lastProgrammedMoves, setLastProgrammedMoves] = useState<
    Record<string, Command[]>
  >({});
  const lastProcessedTurnRef = React.useRef<number>(serverBattle?.turnCount || 0);

  const [coinEffects, setCoinEffects] = useState<{ id: string; pos: Position; kind?: "gain" | "loss" }[]>([]);
  const [botSpeech, setBotSpeech] = useState<{ robotId: string; name: string; text: string } | null>(null);
  const speechTokenRef = React.useRef(0);
  const preRoundBattleRef = React.useRef<BattleState | null>(null);
  const speakAfterRound = React.useCallback((finalState: BattleState) => {
    const before = preRoundBattleRef.current;
    preRoundBattleRef.current = null;
    if (!before || isMultiplayer || !isBotSpeechEnabled() || finalState.enemies.length === 0) return;
    const token = ++speechTokenRef.current;
    const human = finalState.playerRobot;
    const events = buildRoundEvents([before.playerRobot, ...before.enemies], [finalState.playerRobot, ...finalState.enemies], human.id);
    const coinsToWin = finalState.coinsToWin || COINS_TO_WIN;
    const pick = selectBotSpeaker(events, finalState.enemies, coinsToWin, finalState.turnCount);
    if (!pick) return;
    const standings = [finalState.playerRobot, ...finalState.enemies].map(r => ({ name: r.name, coins: r.coins, isHuman: r.id === human.id })).sort((a,b)=>b.coins-a.coins);
    const ctx = { turn: finalState.turnCount, phase: finalState.phase, coinsToWin, humanUsername: user?.username || human.name,
      speaker: { id: pick.bot.id, name: pick.bot.name, personality: personalityForBot(pick.index), coins: pick.bot.coins, rank: standings.findIndex(s=>s.name===pick.bot.name)+1 },
      standings, events, headline: pick.headline };
    // Fire and forget: generation never blocks programming the next turn.
    generateBotLine(ctx).then(line => {
      if (speechTokenRef.current !== token || !line) return;
      setBotSpeech({ robotId: pick.bot.id, name: pick.bot.name, text: line });
      setTimeout(() => { if (speechTokenRef.current === token) setBotSpeech(null); }, botSpeechDurationMs(line));
    }).catch(() => {});
  }, [isMultiplayer, user?.username]);
  const triggerCoinAnimation = (pos: Position, kind: "gain" | "loss" = "gain") => {
    const id = Math.random().toString(36);
    setCoinEffects((prev) => [...prev, { id, pos, kind }]);
    setTimeout(() => {
      setCoinEffects((prev) => prev.filter((e) => e.id !== id));
    }, 1000);
  };

  const {
    isReplaying,
    isSkipping,
    setIsSkipping,
    isReplayingRef,
    activeReplayId,
    currentCommandIndex,
    completedPlayerIds,
    executedMoveCounts,
    playTurnExecution,
  } = useGamePlayback({
    currentViewTurn,
    gameId: gameId || "arcade",
    isTest: new URLSearchParams(window.location.search).get("test") === "true",
    onCoinCollect: (pos) => {
      // The coin sound itself plays through game/sounds.ts in
      // useGamePlayback, under the mute/volume settings.
      triggerCoinAnimation(pos);
    },
    onCoinLoss: (pos) => triggerCoinAnimation(pos, "loss"),
    onHazardEncounter: (type, activeId) => {
      if (!portalMode) pushToDataLayer({
        event: "hazard_encountered",
        hazard_type: type,
        robot_id: activeId,
        gameId: gameId || "arcade",
        turnNumber: battle?.turnCount,
      });
    },
    onReplayComplete: (finalState) => {
      const adsEnabled = import.meta.env.VITE_ADS_ENABLED === "true";
      const shouldShowAd = !portalMode && adsEnabled && !user?.isPremiumUser && finalState.turnCount - lastAdTurnRef.current >= 3;
      if (shouldShowAd) {
        setShowAd(true);
        lastAdTurnRef.current = finalState.turnCount;
        setPendingFinalState(finalState);
      } else {
        setBattle(finalState);
      }
      speakAfterRound(finalState);
    },
  });

  const [pendingFinalState, setPendingFinalState] = useState<BattleState | null>(null);

  const handleCloseAd = () => {
    setShowAd(false);
    if (pendingFinalState) {
      setBattle(pendingFinalState);
      setPendingFinalState(null);
    }
  };

  // Shortest rotation logic
  const [robotVisualDegrees, setRobotVisualDegrees] = useState<Record<string, number>>({});
  // Refresh during playback: restore the last locked program and
  // restart playback from the beginning instead of resetting to a
  // half-executed snapshot with no program. The pending record is
  // only flipped to completed after playback finishes, so a
  // second refresh during the restored replay restarts it again.
  const playbackRestoredRef = React.useRef(false);
  React.useEffect(() => {
    if (playbackRestoredRef.current || isMultiplayer || !playbackStorageKey) return;
    playbackRestoredRef.current = true;
    const record = parsePendingPlayback(safeStorage.getItem(playbackStorageKey));
    const action = pendingPlaybackAction(record, serverBattle.turnCount, serverBattle.phase);
    if (!record || action === "ignore") {
      if (record) safeStorage.removeItem(playbackStorageKey);
      return;
    }
    setLastProgrammedMoves(record.lastProgrammedMoves);
    if (action === "restore-moves") return;
    const first = record.executionLog[0];
    const base: BattleState = {
      ...record.finalState,
      turnCount: record.turnCount,
      phase: "EXECUTION",
      ...(first ? {
        playerRobot: { ...record.finalState.playerRobot, ...first.robots?.find((r: any) => r.id === record.finalState.playerRobot.id) },
        enemies: (record.finalState.enemies || []).map((e: any) => ({ ...e, ...first.robots?.find((r: any) => r.id === e.id) })),
        coins: first.coins ?? record.finalState.coins,
        hazards: first.hazards ?? record.finalState.hazards,
        walls: first.walls ?? record.finalState.walls,
        bullets: first.bullets ?? record.finalState.bullets,
        mines: first.mines ?? record.finalState.mines,
      } : {}),
    };
    authoritativeBattleRef.current = record.finalState;
    executingRef.current = true;
    setIsExecuting(true);
    setBattle(base);
    void (async () => {
      try {
        await playTurnExecution(record.executionLog, record.finalState, setBattle);
        safeStorage.setItem(playbackStorageKey, serializePendingPlayback({ ...record, status: "completed" }));
        setServerBattle(record.finalState);
      } finally {
        executingRef.current = false;
        setIsExecuting(false);
      }
    })();
    // Mount-only restore; serverBattle is the loaded snapshot.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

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

  React.useEffect(() => {
    if (battle) {
      [battle.playerRobot, ...battle.enemies].forEach((r) => {
        const currentDeg = robotVisualDegrees[r.id] || 0;
        const currentFacing = (((currentDeg % 360) + 360) % 360) / 90;
        if (r.facing !== currentFacing) updateVisualDegrees(r.id, r.facing);
      });
    }
  }, [battle]);

  // Sync local battle with server battle only when not replaying
  React.useEffect(() => {
    if (!isReplaying && serverBattle) {
      setBattle(serverBattle);
    }
  }, [serverBattle, isReplaying]);

  // Sync live multiplayer turns
  React.useEffect(() => {
    if (!isMultiplayer) return;
    if (gameStatus === "completed" && currentViewTurn !== -1) {
      // Final moves replay live before standings, even if the
      // player was browsing an earlier turn when the game ended.
      setCurrentViewTurn(-1);
      return;
    }
    if (currentViewTurn !== -1) return;
    const syncLive = async () => {
      const turnFromServer = serverBattle.turnCount;
      if (turnFromServer > lastProcessedTurnRef.current) {
        if (executionLog && executionLog.length > 0) {
          lastProcessedTurnRef.current = turnFromServer;
          const turnData = history?.find((h) => h.turnNumber === turnFromServer - 1);
          if (turnData?.movesData) {
            const progMoves: Record<string, Command[]> = {};
            turnData.movesData.forEach((md: any) => { progMoves[md.playerId] = md.moves; });
            setLastProgrammedMoves(progMoves);
          }
          track("turn_resolved", { mode: "multiplayer", turn: turnFromServer - 1, player_coins_after: serverBattle.playerRobot.coins, leader_coins: Math.max(serverBattle.playerRobot.coins, ...serverBattle.enemies.map((e) => e.coins)), player_count: serverBattle.enemies.length + 1, authenticated: isAuthenticated, ...hazardOutcomeProps(executionLog) });
          track("playback_started", { mode: "multiplayer", turn: turnFromServer - 1, auto_skip: isAlwaysSkip });
          const finalTurn = gameStatus === "completed" ||
            [serverBattle.playerRobot, ...serverBattle.enemies].some((r) => r.coins >= (serverBattle.coinsToWin || COINS_TO_WIN));
          await playTurnExecution(executionLog, serverBattle, setBattle, { forceReplay: finalTurn });
          track("playback_completed", { mode: "multiplayer", turn: turnFromServer - 1, skipped: isSkipping });
          if (finalTurn) onFinalReplayComplete?.();
        } else {
          setBattle(serverBattle);
          lastProcessedTurnRef.current = turnFromServer;
        }
      } else if (turnFromServer === lastProcessedTurnRef.current) {
        if (!isReplayingRef.current) {
          const stateToSync = { ...serverBattle };
          if (hasLockedMoves && stateToSync.phase === "PROGRAMMING") {
            stateToSync.phase = "WAITING";
          }
          setBattle(stateToSync);
        }
      } else if (lastProcessedTurnRef.current === 0) {
        setBattle(serverBattle);
        lastProcessedTurnRef.current = turnFromServer;
      }
    };
    syncLive();
  }, [serverBattle?.turnCount, executionLog, currentViewTurn, hasLockedMoves, history, gameStatus]);

  const handleViewTurn = (turnNum: number) => {
    if (isReplaying) return;
    if (turnNum === -1) {
      setCurrentViewTurn(-1);
      setBattle(serverBattle);
      return;
    }
    const turnData = history?.find((h) => h.turnNumber === turnNum);
    if (turnData) {
      setCurrentViewTurn(turnNum);
      if (turnData.movesData) {
        const progMoves: Record<string, Command[]> = {};
        turnData.movesData.forEach((md: any) => { progMoves[md.playerId] = md.moves; });
        setLastProgrammedMoves(progMoves);
      }
      const firstSnapshot = turnData.executionLog[0];
      const baseBattle: BattleState = {
        ...serverBattle,
        turnCount: turnNum,
        playerRobot: { ...serverBattle.playerRobot, ...firstSnapshot.robots.find((r: any) => r.id === serverBattle.playerRobot.id) },
        enemies: serverBattle.enemies.map((e) => ({ ...e, ...firstSnapshot.robots.find((r: any) => r.id === e.id) })),
        coins: firstSnapshot.coins,
      };
      playTurnExecution(turnData.executionLog, {
        ...baseBattle,
        ...(() => {
          const last = turnData.executionLog[turnData.executionLog.length - 1];
          return {
            playerRobot: { ...baseBattle.playerRobot, ...last.robots.find((r: any) => r.id === baseBattle.playerRobot.id) },
            enemies: baseBattle.enemies.map((e) => ({ ...e, ...last.robots.find((r: any) => r.id === e.id) })),
            coins: last.coins,
          };
        })(),
      }, setBattle);
    }
  };

  const [commandQueue, setCommandQueue] = useState<Command[]>([]);
  // Locking closes the Program/Cards panels so playback gets the
  // full board (the locked program stays visible in the top
  // strip); the next programming phase reopens Program.
  const programLocked = isExecuting || isPending || !!lockedMoves?.length || battle.phase !== "PROGRAMMING";
  const wasProgramLockedRef = React.useRef(programLocked);
  React.useEffect(() => {
    if (programLocked && !wasProgramLockedRef.current && !desktopRailMatches()) {
      // Mobile only: locking closes the sheet so playback gets
      // the full board. The desktop rail keeps its tab, the
      // registers, and the pinned lock/skip button throughout.
      setClosingPanel(null); setActivePanel((current) => (current === "program" || current === "cards" ? null : current));
    }
    // No auto-reopen on the next programming phase: the board
    // stays front and center until a circle button is tapped.
    wasProgramLockedRef.current = programLocked;
  }, [programLocked]);
  const [cardTrashId, setCardTrashId] = useState<string | null>(null);
  const cardTrashTurnRef = React.useRef<number>(battle.turnCount);
  React.useEffect(() => {
    if (cardTrashTurnRef.current !== battle.turnCount) {
      cardTrashTurnRef.current = battle.turnCount;
      setCardTrashId(null);
    }
  }, [battle.turnCount]);
  const programEditsRef = React.useRef({ adds: 0, removes: 0, clears: 0, startedAt: Date.now(), turn: -1, draftRestored: false });
  const analyticsMode = isMultiplayer ? "multiplayer" : tutorialStep !== null && tutorialStep !== undefined ? "tutorial" : "arcade";
  React.useEffect(() => {
    if (battle.phase !== "PROGRAMMING") return;
    if (programEditsRef.current.turn === battle.turnCount) return;
    programEditsRef.current = { adds: 0, removes: 0, clears: 0, startedAt: Date.now(), turn: battle.turnCount, draftRestored: programEditsRef.current.draftRestored };
    track("program_started", { mode: analyticsMode, turn: battle.turnCount, authenticated: isAuthenticated, player_count: battle.enemies.length + 1, bot_count: battle.enemies.filter((e: any) => e.isBot || String(e.id).startsWith("bot-")).length, grid_size: battle.gridSize, coins_to_win: battle.coinsToWin, specials_count: normalizeSpecialMoves(battle.specialMoves).length, player_coins: battle.playerRobot.coins });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [battle.turnCount, battle.phase]);
  const [lockError, setLockError] = useState<string | null>(null);
  // A failed lock reopens the fullscreen Program panel (locking
  // closed it) so the kept queue can be fixed and re-locked.
  React.useEffect(() => {
    if (lockError) { setClosingPanel(null); setPanelInstant(false); setActivePanel("program"); }
  }, [lockError]);
  const [rematchBusy, setRematchBusy] = useState(false);
  const [confirmNewGame, setConfirmNewGame] = useState(false);
  // Draft autosave: programmed-but-not-locked moves survive reload /
  // tab close. Keyed by game + turn; cleared on lock-in (queue reset)
  // and when the turn advances (stale key simply never restores).
  const draftKey = gameId ? `robits-draft-${gameId}-${battle.turnCount}` : playbackStorageKey ? `${playbackStorageKey}-draft-${battle.turnCount}` : null;
  const draftRestoredFor = React.useRef<string | null>(null);
  React.useEffect(() => {
    if (!draftKey || draftRestoredFor.current === draftKey) return;
    draftRestoredFor.current = draftKey;
    if (lockedMoves && lockedMoves.length > 0) return;
    try {
      const raw = safeStorage.getItem(draftKey);
      if (raw) {
        const parsed = JSON.parse(raw);
        const specials = normalizeSpecialMoves(battle.specialMoves);
        const validTypes = new Set<string>([
          CommandType.MOVE_FORWARD, CommandType.MOVE_BACKWARD, CommandType.TURN_LEFT,
          CommandType.TURN_RIGHT, CommandType.STAY, ...specials,
        ]);
        // Drafts are a bare queue (legacy) or {queue, cardTrashId}.
        const draftQueue = Array.isArray(parsed) ? parsed : parsed?.queue;
        const draftTrash = Array.isArray(parsed) ? null : parsed?.cardTrashId;
        const hand = cleanHand(battle.playerRobot.cardHand, battle.enabledCards);
        const validCommand = (c: any) =>
          c && typeof c.id === "string" &&
          (validTypes.has(c.type) ||
            (isCardCommand(c.type) && hand.some((card) => card.id === c.cardId && card.type === c.type)));
        if (Array.isArray(draftQueue) && draftQueue.length > 0 &&
            draftQueue.every(validCommand) &&
            new Set(draftQueue.filter((c: any) => isCardCommand(c.type)).map((c: any) => c.cardId)).size === draftQueue.filter((c: any) => isCardCommand(c.type)).length) {
          programEditsRef.current.draftRestored = true;
          setCommandQueue(draftQueue.slice(0, commandLimitFor(battle.playerRobot, PLAYER_MAX_COMMANDS)));
          if (typeof draftTrash === "string" &&
              hand.some((card) => card.id === draftTrash) &&
              !draftQueue.some((c: any) => c.cardId === draftTrash)) {
            setCardTrashId(draftTrash);
          }
        }
      }
    } catch { /* corrupt draft: start fresh */ }
  }, [draftKey, lockedMoves]);
  React.useEffect(() => {
    if (!draftKey) return;
    try {
      if (commandQueue.length > 0 || cardTrashId) {
        safeStorage.setItem(draftKey, JSON.stringify({ queue: commandQueue, cardTrashId }));
      } else safeStorage.removeItem(draftKey);
    } catch { /* storage full/blocked: draft is best-effort */ }
  }, [draftKey, commandQueue, cardTrashId]);
  const [localExecutionHistory, setLocalExecutionHistory] = useState<any[]>([]);
  // One physical click/tap must program exactly one move. Some
  // devices double-fire click events for a single tap, so ignore
  // a repeat of the same command within a few dozen milliseconds,
  // and always append functionally so a stale queue closure can
  // never resurrect or duplicate moves.
  const lastAddRef = React.useRef<{ type: CommandType; at: number } | null>(null);
  const addToQueue = (type: CommandType, clickDetail = 1) => {
    // Keyboard activation (Enter/Space) reports click detail 0 and
    // must always count, however fast; only pointer taps dedupe.
    const now = Date.now();
    if (clickDetail > 0 && lastAddRef.current?.type === type && now - lastAddRef.current.at < 60) return;
    lastAddRef.current = { type, at: now };
    const limit = commandLimitFor(battle.playerRobot, PLAYER_MAX_COMMANDS);
    if (commandQueue.length < limit) programEditsRef.current.adds += 1;
    setCommandQueue((prev) =>
      prev.length < limit ? [...prev, { id: Math.random().toString(36), type }] : prev
    );
  };
  const addCardToQueue = (card: { id: string; type: CommandType }) => {
    if (cardTrashId === card.id) return;
    const limit = commandLimitFor(battle.playerRobot, PLAYER_MAX_COMMANDS);
    setCommandQueue((prev) => {
      // A card takes a register slot: no queueing past the limit.
      if (prev.length >= limit || prev.some((c) => c.cardId === card.id)) return prev;
      programEditsRef.current.adds += 1;
      return [...prev, { id: Math.random().toString(36), type: card.type, cardId: card.id }];
    });
  };
  // Tutorial step state lives in the tutorial query param; the
  // programmed queue follows the step, so Back unprograms moves
  // from later steps and a reload restores the step's program.
  const handleTutorialStepChange = React.useCallback((step: number, queue: TutorialQueueItem[], cardTrashId: string | null) => {
    setCommandQueue(queue.map((item, i) => ({ id: `tutorial-${step}-${i}`, type: item.type, cardId: item.cardId })));
    setCardTrashId(cardTrashId);
    const tutorialStepDef = TUTORIAL_STEPS[step];
    const target = tutorialStepDef?.target ?? "";
    setClosingPanel(null); setPanelInstant(true);
    if (desktopRailMatches()) {
      // Rail targets (tabs, registers, lock) are always mounted;
      // board steps keep the current tab selected beside the board.
      setActivePanel((current) => {
        const panel = tutorialStepDef?.panel;
        if (panel === "players") return "program";
        return panel ?? (current === "players" ? "program" : current) ?? "program";
      });
    } else {
      setActivePanel(tutorialStepDef?.panel !== undefined ? tutorialStepDef.panel : target.startsWith("cmd-") || target === "lock-program" ? "program" : null);
    }
    try {
      const url = new URL(window.location.href);
      if (url.searchParams.get("tutorial") !== String(step)) {
        url.searchParams.set("tutorial", String(step));
        window.history.replaceState(window.history.state, "", url);
      }
    } catch { /* URL state is best-effort */ }
  }, []);

  const executeTurn = async () => {
    if (executingRef.current) return;
    if (battle.phase !== "PROGRAMMING" || battle.turn !== Team.PLAYER) return;
    executingRef.current = true;
    setIsExecuting(true);
    try {
    const slotLimit = commandLimitFor(battle.playerRobot, PLAYER_MAX_COMMANDS);
    const completedMoves = fillCommandQueue(commandQueue, slotLimit);
    const programProps = programCompositionProps(commandQueue, {
      mode: analyticsMode, turn: battle.turnCount, authenticated: isAuthenticated,
      authored_count: commandQueue.length, slot_limit: slotLimit,
      drained_slots: PLAYER_MAX_COMMANDS - slotLimit,
      empty_slots: Math.max(0, slotLimit - commandQueue.length),
      filled_stay_count: Math.max(0, slotLimit - commandQueue.length),
      adds: programEditsRef.current.adds, removes: programEditsRef.current.removes,
      clears: programEditsRef.current.clears,
      edits: programEditsRef.current.adds + programEditsRef.current.removes + programEditsRef.current.clears,
      draft_restored: programEditsRef.current.draftRestored,
      time_to_program_bucket: bucketSeconds((Date.now() - programEditsRef.current.startedAt) / 1000),
      player_count: battle.enemies.length + 1,
      bot_count: battle.enemies.filter((e: any) => e.isBot || String(e.id).startsWith("bot-")).length,
      grid_size: battle.gridSize, coins_to_win: battle.coinsToWin,
      specials_available: normalizeSpecialMoves(battle.specialMoves).map((m) => String(m).toLowerCase()).join("+") || "none",
      player_coins: battle.playerRobot.coins,
      card_hand_size: normalizeCardHandSize(battle.cardHandSize),
      card_action: commandQueue.some((c) => isCardCommand(c.type)) ? "play" : cardTrashId ? "trash" : "none",
    });
    if (isMultiplayer) {
      startTransitionHook(() => { setBattle((p) => ({ ...p!, phase: "EXECUTION" })); });
      try {
        const response = await fetch(`${API_BASE_URL}/submit-moves`, {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
          body: JSON.stringify({ gameId: numericGameId ?? (/^\d+$/.test(gameId || '') ? parseInt(gameId!) : gameId), turnNumber: battle.turnCount, moves: completedMoves, cardTrashId }),
        });
        if (response.status === 401) { logout(); navigate("/login"); return; }
        const data = await response.json().catch(() => ({}));
        if (!response.ok) {
          // Never silently discard a queued program: keep the draft,
          // return to programming, and say exactly why it failed.
          const message = data.message || `Lock failed (${response.status}). Your queued program was kept.`;
          setLockError(message);
          toast.error(message);
          track("program_submit_failed", { ...programProps, error_kind: "http_error", status_bucket: response.status >= 500 ? "5xx" : "4xx" });
          startTransitionHook(() => { setBattle((p) => ({ ...p!, phase: "PROGRAMMING" })); });
          return;
        }
        setLockError(null);
        track("program_submitted", { ...programProps, deadline_passed: !!data.deadlinePassed, turn_executed: !!data.turnExecuted });
        // Remember the locked program so it stays visible while
        // waiting/playback, even before the server echoes it back.
        setLastProgrammedMoves((prev) => ({ ...prev, [battle.playerRobot.id]: completedMoves }));
        if (data.deadlinePassed) toast.info(data.message || "Turn deadline passed; your robit auto-STAYed.");
        else toast.success("Program locked in.");
        setCommandQueue([]);
        setCardTrashId(null);
        if (!data.turnExecuted) {
          startTransitionHook(() => { setBattle((p) => ({ ...p!, phase: "WAITING" })); });
        }
      } catch (err: any) {
        const message = err?.message || "Lock failed. Your queued program was kept.";
        setLockError(message);
        toast.error(message);
        track("program_submit_failed", { ...programProps, error_kind: "network_error" });
        startTransitionHook(() => { setBattle((p) => ({ ...p!, phase: "PROGRAMMING" })); });
      }
      return;
    }

    // Arcade Mode
    const authoritative =
      authoritativeBattleRef.current?.turnCount === battle.turnCount &&
      authoritativeBattleRef.current?.playerRobot?.id === battle.playerRobot.id
        ? authoritativeBattleRef.current
        : battle;
    preRoundBattleRef.current = authoritative;
    setBotSpeech(null); speechTokenRef.current++;
    setBattle((p) => ({ ...p!, isThinking: true }));
    const progMoves: Record<string, any> = {
      [battle.playerRobot.id]: { commands: completedMoves, cardTrashId },
    };
    const isTutorialGame = parseTutorialStep(window.location.search) !== null;
    for (const enemy of battle.enemies) {
      // Tutorial bot runs a fixed script for its two turns so the
      // lesson is deterministic; after that it plays normally.
      const scripted = isTutorialGame ? TUTORIAL_BOT_PROGRAMS[battle.turnCount] : undefined;
      const planned = scripted
        ? { commands: scripted, cardId: null, cardTrashId: null }
        : await getEnemyMove(authoritative, enemy.id);
      const plays = [...(((planned as any).cardPlays ?? []) as any[])];
      const moves = planned.commands.map((type) => {
        const idx = plays.findIndex((p: any) => p.type === type);
        const play = idx >= 0 ? plays.splice(idx, 1)[0] : null;
        return {
          id: Math.random().toString(36),
          type,
          ...(play ? { cardId: play.cardId } : {}),
        };
      });
      progMoves[enemy.id] = { commands: moves, cardTrashId: planned.cardTrashId || null };
    }
    setLastProgrammedMoves(progMoves);
    setBattle((p) => ({ ...p!, isThinking: false }));
    const { finalState, snapshots } = simExecuteTurn(authoritative, progMoves, new URLSearchParams(window.location.search).get("test") === "true", battle.turnSequencing);
    authoritativeBattleRef.current = finalState;
    const viewerId = battle.playerRobot.id;
    const displayFinalState = battleForViewer(finalState, viewerId);
    const liveSnapshots = executionLogForViewer(snapshots, viewerId, "live");
    setLocalExecutionHistory((previous) => [
      ...previous,
      {
        turnNumber: battle.turnCount,
        movesData: [battle.playerRobot, ...battle.enemies].map((robot) => ({
          playerId: robot.id,
          name: robot.name,
          // Commands only: a trashed card's type stays private.
          moves: progMoves[robot.id]?.commands || [],
        })),
        // History is playback: other robits' mine placements
        // hide again; explosions stay revealed.
        executionLog: executionLogForViewer(snapshots, viewerId, "playback"),
      },
    ].slice(-10));
    setCommandQueue([]);
    setCardTrashId(null);
    track("program_submitted", programProps);
    track("turn_resolved", {
      mode: analyticsMode, turn: battle.turnCount,
      player_coins_before: battle.playerRobot.coins,
      player_coins_after: finalState.playerRobot.coins,
      coins_delta: finalState.playerRobot.coins - battle.playerRobot.coins,
      leader_coins: Math.max(finalState.playerRobot.coins, ...finalState.enemies.map((e) => e.coins)),
      player_leading: finalState.playerRobot.coins >= Math.max(...finalState.enemies.map((e) => e.coins), 0),
      bot_count: battle.enemies.length, authenticated: isAuthenticated,
      ...hazardOutcomeProps(snapshots),
    });
    if (playbackStorageKey) {
      safeStorage.setItem(playbackStorageKey, serializePendingPlayback({
        version: 1,
        status: "pending",
        turnCount: battle.turnCount,
        finalTurnCount: displayFinalState.turnCount,
        executionLog: liveSnapshots,
        finalState: displayFinalState,
        lastProgrammedMoves: progMoves,
      }));
    }
    track("playback_started", { mode: analyticsMode, turn: battle.turnCount, auto_skip: isAlwaysSkip });
    await playTurnExecution(liveSnapshots, displayFinalState, setBattle);
    if (playbackStorageKey) {
      safeStorage.setItem(playbackStorageKey, serializePendingPlayback({
        version: 1,
        status: "completed",
        turnCount: battle.turnCount,
        finalTurnCount: displayFinalState.turnCount,
        executionLog: liveSnapshots,
        finalState: displayFinalState,
        lastProgrammedMoves: progMoves,
      }));
    }
    track("playback_completed", { mode: analyticsMode, turn: battle.turnCount, skipped: isSkipping });
    setServerBattle(displayFinalState);
    } finally {
      executingRef.current = false;
      setIsExecuting(false);
    }
  };

  const winningRobot = battle ? [battle.playerRobot, ...battle.enemies].find((r) => r.coins >= (battle.coinsToWin || COINS_TO_WIN)) : null;
  const handleTileClick = (pos: Position) => {
    if (activeTile && isSamePos(activeTile, pos)) setActiveTile(null);
    else setActiveTile(pos);
  };

  if (!battle) {
    return <div className="h-full min-h-0 flex items-center justify-center bg-[#020617] text-cyan-400 font-orbitron font-black uppercase tracking-widest animate-pulse">Establishing Tactical Link...</div>;
  }

  const handlePortalNewGame = () => {
    setConfirmNewGame(false);
    setClosingPanel(null);
    setPanelInstant(true);
    setActivePanel(null);
    setActiveTile(null);
    setCenterRequest(null);
    setBotSpeech(null);
    setCoinEffects([]);
    setCommandQueue([]);
    setCardTrashId(null);
    setLastProgrammedMoves({});
    setLocalExecutionHistory([]);
    onQuit();
  };

  const handleReset = () => {
    setCommandQueue([]);
    setBattle(serverBattle);
    if (onReset) onReset();
  };

  const turnPhaseText = `Turn ${battle.turnCount} · ${isSkipping
    ? "Calculating..."
    : isReplaying
      ? "Replay Active"
      : battle.phase === "WAITING"
        ? "Waiting for other operators"
        : gameStatus === "completed"
          ? "Game completed"
          : battle.phase === "PROGRAMMING"
            ? "Programming phase"
            : "Playback"}`;
  const autoSkipToggle = (
    <label className="flex items-center gap-2 cursor-pointer">
      <input
        type="checkbox"
        aria-label="Auto-skip playback"
        className="sr-only peer"
        checked={isAlwaysSkip}
        onChange={(e) => { setIsAlwaysSkip(e.target.checked); safeStorage.setItem("always_skip_playback", String(e.target.checked)); track("settings_changed", { setting: "auto_skip_playback", enabled: e.target.checked, surface: "in_game" }); }}
      />
      <span className="text-[9px] font-bold text-slate-400 uppercase">Auto-Skip</span>
      <span className="relative inline-flex h-6 w-11 shrink-0 rounded-full bg-slate-800 transition-colors after:absolute after:left-[2px] after:top-[2px] after:h-5 after:w-5 after:rounded-full after:border after:border-gray-300 after:bg-white after:transition-transform peer-checked:bg-cyan-600 peer-checked:after:translate-x-full peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-cyan-400" />
    </label>
  );
  const muteToggle = (
    <button
      type="button"
      aria-label={isMuted ? "Muted, unmute sounds" : "Sound, mute sounds"}
      aria-pressed={isMuted}
      title={isMuted ? "Unmute sounds" : "Mute sounds"}
      onClick={() => { const next = !isMuted; setIsMuted(next); setSoundMuted(next); track("settings_changed", { setting: "sound_muted", enabled: next, surface: "in_game" }); }}
      className="flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center gap-1.5 rounded px-2 text-cyan-400 hover:bg-slate-700"
    >
      {isMuted ? <VolumeX size={16} aria-hidden="true" /> : <Volume2 size={16} aria-hidden="true" />}
      <span className="text-[9px] font-bold text-slate-400 uppercase">{isMuted ? "Muted" : "Sound"}</span>
    </button>
  );
  // Skip is offered during any replay, auto-skip included: the
  // final turn replays despite auto-skip, and it must be skippable.
  const skipOrAuto = isReplaying && !isSkipping ? (
    <button
      type="button"
      onClick={() => { track("playback_skipped", { mode: analyticsMode, turn: battle.turnCount }); setIsSkipping(true); }}
      aria-label="Skip playback"
      className="flex min-h-[44px] shrink-0 items-center rounded bg-cyan-500 px-4 py-1 text-[10px] font-black uppercase tracking-widest text-slate-950 hover:bg-cyan-400"
    >
      Skip
    </button>
  ) : isAlwaysSkip && battle.phase === "PROGRAMMING" ? (
    <span className="rounded bg-slate-800 px-2 py-1 text-[9px] font-black uppercase tracking-widest text-cyan-300" role="status">
      Auto skip enabled
    </span>
  ) : null;

  const programProps = {
    playerLockStatus, commandQueue, setCommandQueue, addToQueue, executeTurn,
    battle, isGameOver: !!winningRobot, lockedMoves, lockedCardTrashId,
    cardTrashId, setCardTrashId, addCardToQueue,
    lastProgrammedMoves: lastProgrammedMoves[battle.playerRobot.id],
    playback: { isReplaying, activeReplayId, currentCommandIndex, executedMoveCounts },
    isMultiplayer, isPending: isPending || isExecuting,
    onProgramEdit: (action: string, count: number) => {
      if (action === "clear") programEditsRef.current.clears += 1;
      if (action === "remove") programEditsRef.current.removes += count;
    },
  };
  const programState = deriveProgramState(programProps);
  currentHandIdsRef.current = programState.hand.map((card: any) => card.id);
  const hasUnseenCards = programState.cardHandSize > 0 && programState.hand.some((card: any) => !seenCardIds.includes(card.id));
  const togglePanel = (panel: ArenaPanel) => {
    // A tile callout must not float over an opening panel sheet.
    setActiveTile(null);
    setConfirmNewGame(false);
    track("sidebar_section_toggled", { section: panel, open: activePanel !== panel, surface: isDesktop ? "desktop_rail" : "circle_bar" });
    if (isDesktop) {
      // Tabs select, never close: one panel is always in the rail.
      if (closeTimerRef.current) clearTimeout(closeTimerRef.current);
      setClosingPanel(null);
      setPanelInstant(true);
      setActivePanel(panel);
      return;
    }
    if (activePanel === panel) { closePanel(); return; }
    if (closeTimerRef.current) clearTimeout(closeTimerRef.current);
    setClosingPanel(null);
    // Switching panel-to-panel is instant; opening from the
    // board animates in.
    setPanelInstant(!!activePanel);
    setActivePanel(panel);
  };
  const renderedPanel = activePanel ?? closingPanel;
  // Polytopia's four circle buttons, in order. Each opens its
  // own panel sheet; tapping the active one closes it.
  const playerRank = 1 + [battle.playerRobot, ...battle.enemies].filter((r) => r.coins > battle.playerRobot.coins).length;
  const playerRankLabel = `${playerRank}${playerRank % 100 >= 11 && playerRank % 100 <= 13 ? "th" : ["th", "st", "nd", "rd"][Math.min(playerRank % 10, 4)] ?? "th"}`;
  const circleButtons: {
    id: ArenaPanel;
    label: string;
    icon: React.ReactNode;
    badge?: React.ReactNode;
    badgeKind?: "position" | "new" | "lock";
    ariaLabel?: string;
    tutorialTarget?: string;
  }[] = [
    {
      id: "settings",
      label: "Menu",
      icon: <Menu size={22} aria-hidden="true" data-testid="menu-hamburger-icon" />,
      ariaLabel: "Menu",
      tutorialTarget: "menu-toggle",
    },
    {
      id: "players",
      label: "Players",
      icon: <Users size={22} aria-hidden="true" />,
      badge: playerRankLabel,
      badgeKind: "position",
      ariaLabel: `Players ${playerRankLabel}, you are in ${playerRankLabel} place with ${battle.playerRobot.coins} coin${battle.playerRobot.coins === 1 ? "" : "s"}`,
      tutorialTarget: "players-toggle",
    },
    {
      id: "program",
      label: "Program",
      icon: <ListOrdered size={22} aria-hidden="true" />,
      badge: programState.isLocked
        ? <Lock size={12} aria-hidden="true" data-testid="program-lock-icon" />
        : <LockOpen size={12} aria-hidden="true" data-testid="program-unlock-icon" />,
      badgeKind: "lock",
      ariaLabel: `Program, ${programState.isLocked ? "locked" : "unlocked"}${commandQueue.length ? `, ${commandQueue.length} command${commandQueue.length === 1 ? "" : "s"} queued` : ""}`,
      tutorialTarget: "program-toggle",
    },
    {
      id: "cards",
      label: "Cards",
      icon: <PlayingCardsFan size={22} aria-hidden="true" />,
      badge: hasUnseenCards ? "New" : undefined,
      badgeKind: "new",
      ariaLabel: hasUnseenCards ? "Cards New, new cards unseen" : "Cards",
      tutorialTarget: "cards-toggle",
    },
  ];
  const panelTitles: Record<ArenaPanel, string> = {
    settings: "Menu",
    players: "Players",
    program: "Program",
    cards: "Cards",
  };

  const gameInfoContent = (
<div className="p-4 overflow-y-auto max-h-[calc(85vh-4rem)] space-y-4 text-sm text-slate-300">
  <dl className="grid grid-cols-2 gap-x-4 gap-y-2">
    <dt className="font-bold text-slate-400">Game</dt>
    <dd>{gameName || (isMultiplayer ? "Multiplayer game" : "Arcade")}</dd>
    <dt className="font-bold text-slate-400">Status</dt>
    <dd className="capitalize">{(gameStatus || battle.phase).toLowerCase()}</dd>
    <dt className="font-bold text-slate-400">Turn</dt>
    <dd>{battle.turnCount}</dd>
    <dt className="font-bold text-slate-400">Phase</dt>
    <dd className="capitalize">{battle.phase.toLowerCase()}</dd>
    <dt className="font-bold text-slate-400">Grid</dt>
    <dd>{battle.gridSize || GRID_SIZE} x {battle.gridSize || GRID_SIZE}</dd>
    <dt className="font-bold text-slate-400">Coins to win</dt>
    <dd>{battle.coinsToWin || COINS_TO_WIN}</dd>
    <dt className="font-bold text-slate-400">Constant moves</dt>
    <dd>{specialMovesLabel(battle.specialMoves)}</dd>
    <dt className="font-bold text-slate-400">Cards</dt>
    <dd>{cardHandLabel(battle.cardHandSize, battle.enabledCards)}</dd>
    <dt className="font-bold text-slate-400">Turn order</dt>
    <dd>Interleaved: slot 1 for every robit in player order, then slot 2, and so on.</dd>
    <dt className="font-bold text-slate-400">Hazards</dt>
    <dd>{battle.hazards.length === 0 ? "None" : [...new Set(battle.hazards.map((h) => h.type.toLowerCase().replaceAll("_", " ")))].join(", ")}</dd>
  </dl>
  <div>
    <h3 className="font-black uppercase tracking-widest text-slate-400 text-xs mb-2">Special timing</h3>
    <ul className="list-disc pl-5 space-y-1">
      <li>Shoot: the bullet enters the next tile when fired, then advances one tile at the start of each following round, across turns, until it hits a robit, a wall, or the edge. A hit robit loses 1 coin only and is never pushed; moving onto a bullet also costs 1 coin only. A bullet that runs into another bullet pushes it, and any contiguous chain of bullets, one tile in its direction; pushed bullets keep their own direction, and a wall or the edge behind the chain stops the chain. Your own bullet never hits you.</li>
      <li>Laser card: instant beam until a wall stops it, done immediately.</li>
      <li>Shield: up for the rest of the turn, blocks exactly one hit, then drops. It must already be up when a bullet arrives.</li>
      <li>Mine: placed hidden on your tile, not on a coin spawner. Only you see its marker; placement is shown during execution, then it hides again, and an explosion reveals it. It is inactive while you stand on it and arms when you leave; after that the next robit to land there, including you, loses 1 coin and the mine is spent.</li>
      <li>Blast: shocks the 8 tiles around you; robits hit program one fewer slot next turn.</li>
      <li>Cards: your hand is private. Play any number of cards, each taking one of your register slots, and/or trash one (its type stays private). Hands refill after the turn.</li>
    </ul>
  </div>
  <div>
    <h3 className="font-black uppercase tracking-widest text-slate-400 text-xs mb-2">Players</h3>
    <ul className="flex flex-col space-y-1">
      {[displayBattle.playerRobot, ...displayBattle.enemies].map((robot) => {
        const lock = playerLockStatus?.find((entry: any) => entry.playerId === robot.id);
        return (
          <li key={robot.id}>
            <PlayerCard username={robot.name} robotShape={robot.robotShape} patternPreset={robot.patternPreset} patternScale={robot.patternScale} patternBg={robot.patternBg} patternFg={robot.patternFg} color={robot.color} isHost={robot.role === 'PLAYER_1'} isBot={robot.isBot} avatarSizeClass="h-7 w-7" linkProfile={false} nameClassName="text-slate-100">
              <span className="flex items-center justify-between gap-2">
                <span>{robot.coins}/{battle.coinsToWin || COINS_TO_WIN} coins</span>
                {isMultiplayer ? <span>{lock ? "Locked in" : "Programming"}</span> : null}
              </span>
            </PlayerCard>
          </li>
        );
      })}
    </ul>
  </div>
</div>
  );

  // Shared panel content: the mobile lower sheet and the desktop
  // rail tabpanel render the exact same components and controls;
  // only the chrome around them differs.
  const playersPanelContent = (
    <div>
      <ScoreDisplay variant="list" onSelectPlayer={(robot) => { if (!isDesktop) closePanel(); setCenterRequest({ position: robot.position, nonce: Date.now() }); }} battle={displayBattle} playerLockStatus={playerLockStatus} activePlayerId={activeReplayId || undefined} programmedMoves={lastProgrammedMoves} currentCommandIndex={currentCommandIndex} completedPlayerIds={completedPlayerIds} executedMoveCounts={executedMoveCounts} />
      <div className="flex items-center justify-between gap-2 px-2 py-1">
        <span className="text-[10px] font-black uppercase tracking-widest text-slate-300" role="status">
          {(() => {
            const robots = [displayBattle.playerRobot, ...displayBattle.enemies];
            const top = Math.max(...robots.map((r) => r.coins));
            const leaders = robots.filter((r) => r.coins === top);
            return leaders.length === 1 ? `${leaders[0].name} is winning` : "Tie for 1st";
          })()}
        </span>
        <span className="text-[10px] font-black uppercase tracking-widest text-slate-500">
          First to {battle.coinsToWin || COINS_TO_WIN} coins
        </span>
      </div>
    </div>
  );
  const desktopPlayers = (
    <section aria-label="Players" className="mt-3 shrink-0">
      <ScoreDisplay variant="rail" onSelectPlayer={(robot) => setCenterRequest({ position: robot.position, nonce: Date.now() })} battle={displayBattle} playerLockStatus={playerLockStatus} activePlayerId={activeReplayId || undefined} programmedMoves={lastProgrammedMoves} currentCommandIndex={currentCommandIndex} completedPlayerIds={completedPlayerIds} executedMoveCounts={executedMoveCounts} />
      <div className="flex items-center justify-between gap-2 px-1 pt-1">
        <span className="text-[10px] font-black uppercase tracking-widest text-slate-300" role="status">
          {(() => {
            const robots = [displayBattle.playerRobot, ...displayBattle.enemies];
            const top = Math.max(...robots.map((r) => r.coins));
            const leaders = robots.filter((r) => r.coins === top);
            return leaders.length === 1 ? `${leaders[0].name} is winning` : "Tie for 1st";
          })()}
        </span>
        <span className="text-[10px] font-black uppercase tracking-widest text-slate-500">
          Tap a player to center
        </span>
      </div>
    </section>
  );
  const panelContent = (panel: ArenaPanel) => {
    if (panel === "settings") {
      return (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 px-1">
            <span className="text-[10px] font-black uppercase tracking-widest text-slate-400">{turnPhaseText}</span>
            {autoSkipToggle}
            {muteToggle}
          </div>
          <Accordion title="Game Info" icon={<Info size={14} />} defaultOpen={false}>{gameInfoContent}</Accordion>
          <Accordion title="Intel" icon={<Zap size={14} />} defaultOpen={false}>
            <HazardIntelContent turnSequencing={battle.turnSequencing} specialMoves={battle.specialMoves} cardHandSize={battle.cardHandSize} enabledCards={battle.enabledCards} />
          </Accordion>
          <Accordion title="Theme" icon={<Palette size={14} />} defaultOpen={false}><ThemePicker surface="game_menu" compact /></Accordion>
          <Accordion title="Field Status" icon={<User size={14} />} defaultOpen={false}><FieldStatus battle={battle} /></Accordion>
          <Accordion title="Log" icon={<Logs size={14} />} defaultOpen={false}><Log battle={battle} executionLog={executionLog} history={history?.length ? history : localExecutionHistory} /></Accordion>
          {!portalMode && <FeedbackButton variant="sidebar" gameId={gameId || "arcade"} />}
          {portalMode && confirmNewGame ? (
            <div role="alertdialog" aria-label="Start a new game?" className="space-y-2 rounded border border-red-500/50 bg-red-950/40 p-3">
              <p className="text-sm font-bold text-slate-100">Start a new game? This match will be abandoned.</p>
              <div className="flex gap-2">
                <button onClick={handlePortalNewGame} className="btn-danger flex-1 rounded px-3 py-2.5 text-sm font-bold">Yes, new game</button>
                <button onClick={() => setConfirmNewGame(false)} className="flex-1 rounded bg-slate-800 px-3 py-2.5 text-sm font-bold text-slate-100 hover:bg-slate-700">Keep playing</button>
              </div>
            </div>
          ) : (
            <button onClick={() => portalMode ? setConfirmNewGame(true) : onQuit()} className="btn-danger flex w-full items-center gap-3 rounded px-3 py-2.5 text-sm font-bold"><LogOut size={14} aria-hidden="true" /> {portalMode ? "NEW GAME" : "EXIT TO MENU"}</button>
          )}
        </div>
      );
    }
    if (panel === "players") return playersPanelContent;
    if (panel === "program") {
      return (
        <div>
          <ProgramPanelContent {...programProps} rail={isDesktop} hideLock={isDesktop} />
          {isDesktop && (
            <p className="mt-4 px-1 text-xs leading-relaxed text-slate-400">
              Registers fill left to right and every robit executes slot by slot in player order.
              Empty slots stay. Cards played from the Cards tab each take a register slot.
            </p>
          )}
        </div>
      );
    }
    // Cards. The desktop mock adds place/New badges above the
    // hand; players are pinned at the rail top. Mobile keeps the
    // hand exactly as it was.
    return (
      <div>
        {isDesktop && (
          <div className="mb-3 flex items-center justify-between gap-2 px-1">
            <span className="flex items-center gap-1.5 text-xs font-black text-amber-400">
              <span aria-hidden="true" className="h-2 w-2 rounded-full bg-amber-400" />
              {playerRankLabel} place
            </span>
            {hasUnseenCards && <span className="text-xs font-black text-amber-400">New cards</span>}
          </div>
        )}
        <CardsPanelContent {...programProps} rail={isDesktop} />
        {isDesktop && programState.cardHandSize > 0 && (
          <p className="mt-3 px-1 text-xs text-slate-400">Any number of cards may be played. Each takes a register slot.</p>
        )}
      </div>
    );
  };
  const panelBadge = (button: (typeof circleButtons)[number]) =>
    button.badge !== undefined ? (
      <span
        aria-hidden="true"
        data-testid={button.id === "program" ? "program-lock-state" : `${button.id}-count`}
        {...(button.badgeKind === "position" ? { "data-position-badge": "true" } : {})}
        {...(button.badgeKind === "new" ? { "data-new-badge": "true" } : {})}
        {...(button.id === "program" ? { "data-lock-state": programState.isLocked ? "locked" : "unlocked" } : {})}
        className={`absolute -right-0.5 -top-0.5 flex h-5 min-w-5 items-center justify-center rounded-full px-1 text-[10px] font-black leading-none ${
          button.badgeKind === "position"
            ? "bg-amber-400 text-slate-950 ring-2 ring-amber-200"
            : button.id === "cards" ? "bg-amber-400 px-1.5 text-slate-950"
            : button.id === "program" ? (programState.isLocked ? "bg-fuchsia-500 text-white ring-2 ring-fuchsia-300" : "bg-emerald-400 text-slate-950 ring-2 ring-emerald-200")
            : "bg-fuchsia-500 text-white"
        }`}
      >
        {button.badge}
      </span>
    ) : null;
  const onRailTabKeyDown = (event: React.KeyboardEvent) => {
    const current = activePanel && activePanel !== "players" ? activePanel : "program";
    const next = nextArenaPanel(current, event.key, DESKTOP_PANEL_ORDER);
    if (!next) return;
    event.preventDefault();
    togglePanel(next);
    circleButtonRefs.current[next]?.focus();
  };
  const railSubtitle = isSkipping
    ? "Calculating..."
    : isReplaying
      ? "Watch the programs play out."
      : battle.phase === "WAITING"
        ? "Waiting for other operators."
        : gameStatus === "completed" || winningRobot
          ? "Game completed."
          : battle.phase === "PROGRAMMING"
            ? "Program your robit."
            : "Playback.";

  return (
    <div data-testid="battle-arena" data-layout={isDesktop ? "desktop-rail" : "mobile"} className={`relative h-full min-h-0 w-full max-w-full touch-none select-none overflow-hidden overscroll-none p-0 font-rajdhani ${isDesktop ? "flex bg-[var(--theme-bg)] [container-type:size]" : "bg-[#020617]"}`}>
      <div className="sr-only" role="status" aria-live="polite" data-testid="turn-results">
        {(() => {
          const last = history && history.length ? history[history.length - 1] : null;
          const snaps = last?.executionLog || executionLog || [];
          const final = snaps.length ? snaps[snaps.length - 1] : null;
          if (!final || battle.turnCount <= 1) return "";
          const robots = (final.robots || []).map((r: any) =>
            `${r.name} at column ${r.position.x + 1}, row ${r.position.y + 1}, facing ${["North", "East", "South", "West"][r.facing]}, with ${coinLabel(r.coins)}${r.drainedSlots ? `, blast-drained ${r.drainedSlots} slot${r.drainedSlots > 1 ? "s" : ""} this turn` : ""}`).join("; ");
          const specials = snaps.filter((s: any) => s.effect).map((s: any) => s.reason).join(". ");
          return `Turn ${battle.turnCount - 1} results: ${specials ? specials + ". " : ""}${robots}. Coins on board: ${(final.coins || []).length}. Now programming turn ${battle.turnCount}.`;
        })()}
      </div>
      <div className="sr-only" role="status" aria-live="polite">
        {`Turn ${battle.turnCount}. Phase: ${battle.phase === "WAITING" ? "waiting for other operators" : battle.phase.toLowerCase()}. Your robit is at column ${battle.playerRobot.position.x + 1}, row ${battle.playerRobot.position.y + 1}, facing ${["North", "East", "South", "West"][battle.playerRobot.facing]}, with ${coinLabel(battle.playerRobot.coins)}.`}
      </div>
      {!isDesktop && <ActiveProgramBar {...programProps} flushTop />}
      <div data-testid="board-column" className={isDesktop ? "relative flex h-full min-h-0 shrink-0 flex-col overflow-hidden w-[min(100cqh,calc(100cqw-400px))]" : "absolute inset-0 flex min-h-0 w-full flex-col overflow-hidden"}>
        <BoardSummary battle={battle} visuallyHidden />
        <div className="sr-only" role="status" aria-live="polite">{botSpeech ? `${botSpeech.name} says: ${botSpeech.text}` : ""}</div>
        <GameBoard
          botSpeech={botSpeech}
          battle={displayBattle}
          robotVisualDegrees={robotVisualDegrees}
          coinEffects={coinEffects}
          activeTile={activeTile}
          onTileClick={handleTileClick}
          isReplaying={isReplaying}
          isAlwaysSkip={isAlwaysSkip}
          isSkipping={isSkipping}
          setIsAlwaysSkip={setIsAlwaysSkip}
          setIsSkipping={setIsSkipping}
          onQuit={onQuit}
          setShowMobileIntel={setShowMobileIntel}
          gameId={gameId}
          isMultiplayer={isMultiplayer}
          gameName={gameName}
          onReset={handleReset}
          programPanelOpen={!isDesktop && !!renderedPanel && renderedPanel !== "settings"}
          centerRequest={centerRequest}
          initialWholeBoard={portalMode || (tutorialStep !== null && tutorialStep !== undefined)}
          portalMode={portalMode}
          controlsInRail={isDesktop}
          onBoardControlsReady={handleBoardControlsReady}
        />
      {challengeTarget && !winningRobot && !isReplaying && (
        <div className={`absolute inset-x-2 ${isDesktop ? "bottom-4" : "bottom-[calc(4.25rem+env(safe-area-inset-bottom))]"} z-30 flex flex-wrap items-center gap-3 rounded-xl border border-cyan-800 bg-slate-900 px-4 py-2`} role="status">
          <span className="font-orbitron font-black text-cyan-300 uppercase tracking-widest text-xs">
            Challenge target: beat {challengeTarget.score} coins
          </span>
          <span className="text-slate-400 text-xs">
            Set by {challengeTarget.challengerName}. You have {coinLabel(battle.playerRobot.coins)}.
          </span>
        </div>
      )}
      {winningRobot && !isReplaying && (isMultiplayer ? !!gameId : tutorialStep === null || tutorialStep === undefined) && (() => { if (isMultiplayer) trackOncePerPageLoad("rematch-offered", "rematch_offered", { mode: "multiplayer", won: winningRobot.id === battle.playerRobot.id, turns: battle.turnCount }); return true; })() && (
        <div className={`absolute inset-x-2 ${isDesktop ? "bottom-4" : "bottom-[calc(4.25rem+env(safe-area-inset-bottom))]"} z-30 flex flex-wrap items-center gap-3 rounded-xl border border-fuchsia-800 bg-slate-900 p-4`} role="status">
          <span className="font-orbitron font-black text-fuchsia-400 uppercase tracking-widest">
            {winningRobot.id === battle.playerRobot.id ? "Victory" : `${winningRobot.name} wins`}
          </span>
          {challengeTarget && (
            <span className="text-slate-200 text-sm font-bold">
              {battle.playerRobot.coins > challengeTarget.score
                ? `You beat the challenge target of ${challengeTarget.score} coins with ${battle.playerRobot.coins}.`
                : battle.playerRobot.coins === challengeTarget.score
                  ? `You matched the challenge target of ${challengeTarget.score} coins. Beat it to win the challenge.`
                  : `The challenge target was ${challengeTarget.score} coins. You scored ${battle.playerRobot.coins}.`}
            </span>
          )}
          {isMultiplayer && gameId && (
          <button
            disabled={rematchBusy}
            onClick={async () => {
              if (rematchBusy) return;
              setRematchBusy(true);
              try {
                const res = await fetch(`${API_BASE_URL}/create-rematch`, {
                  method: "POST",
                  headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
                  body: JSON.stringify({ gameId: numericGameId ?? gameId }),
                });
                const data = await res.json().catch(() => ({}));
                if (!res.ok) throw new Error(data.message || "Play again failed");
                track("rematch_opted_in", { mode: "multiplayer", existing: !!data.existing, won: winningRobot.id === battle.playerRobot.id });
                toast.success(data.existing ? "Play-again lobby is already open. You are in." : "Play-again lobby created. You are in; waiting for the other operators to opt in.");
                navigate(`/game/${data.publicId || data.gameId}`);
              } catch (e: any) { toast.error(e.message || "Play again failed"); setRematchBusy(false); }
            }}
            className="bg-fuchsia-600 hover:bg-fuchsia-500 disabled:opacity-50 text-white font-black py-2 px-5 rounded-md text-xs uppercase tracking-widest"
          >
            {rematchBusy ? "Opening play-again lobby..." : "Play again"}
          </button>
          )}
          {!portalMode && <ChallengeButton
            kind={isMultiplayer ? "multiplayer" : "arcade"}
            battle={isMultiplayer ? undefined : battle}
            gameId={isMultiplayer ? (numericGameId ?? gameId) : undefined}
            reshared={!!challengeReshared}
          />}
          {!isMultiplayer && onReset && (
            <button onClick={onReset} className="bg-fuchsia-600 hover:bg-fuchsia-500 text-white font-black py-2 px-5 rounded-md text-xs uppercase tracking-widest">
              Play again
            </button>
          )}
          {!portalMode && <span className="text-slate-400 text-xs">
            {isMultiplayer
              ? "Play again invites everyone from this game. Challenge someone sends a link with this result."
              : "Challenge someone sends a link with this board and your score to beat."}
          </span>}
        </div>
      )}
      {lockError && (
        <div role="alert" aria-live="assertive" className={`absolute inset-x-2 ${isDesktop ? "bottom-4" : "bottom-[calc(4.25rem+env(safe-area-inset-bottom))]"} z-30 rounded-lg border border-red-500/60 bg-red-950/60 px-4 py-2 text-sm font-bold text-red-200`}>
          {lockError} Your queued program was kept.
        </div>
      )}
      {!isDesktop && skipOrAuto && !activePanel && (
        <div className="pointer-events-none absolute inset-x-0 bottom-[calc(4.25rem+env(safe-area-inset-bottom))] sm:bottom-[calc(5.5rem+env(safe-area-inset-bottom))] z-40 flex justify-center [&>*]:pointer-events-auto">
          {skipOrAuto}
        </div>
      )}
      </div>
      {isDesktop && (() => {
        const selectedPanel = activePanel && activePanel !== "players" ? activePanel : "program";
        return (
          <aside data-testid="desktop-rail" aria-label="Game controls" className="relative flex h-full min-h-0 min-w-[400px] flex-1 flex-col border-l border-slate-700/60 bg-[var(--theme-bg)] text-[var(--theme-ink)]">
            <div className="mx-auto flex h-full min-h-0 w-full max-w-[640px] flex-col px-5">
              <header className="shrink-0 pt-5">
                <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                  <span className="text-2xl font-black uppercase tracking-wide">Robits</span>
                  <span className="text-sm font-black uppercase tracking-widest text-cyan-400">
                    {gameName || (isMultiplayer ? "Multiplayer" : "Arcade")}
                  </span>
                  {isAlwaysSkip && (battle.phase === "PROGRAMMING" || isReplaying) && (
                    <span className="rounded bg-slate-800 px-2 py-1 text-[9px] font-black uppercase tracking-widest text-cyan-300" role="status">
                      Auto skip enabled
                    </span>
                  )}
                </div>
                <p className="mt-1 text-sm text-slate-400">{railSubtitle}</p>
                <p className="mt-0.5 text-sm font-black text-amber-400">
                  Turn {battle.turnCount} · First to {battle.coinsToWin || COINS_TO_WIN} <span aria-hidden="true">●</span>
                </p>
              </header>
              <div data-testid="rail-board-controls" className="mt-3 flex shrink-0 items-center gap-2" role="group" aria-label="Board view controls">
                <span className="text-[10px] font-black uppercase tracking-widest text-slate-400">Board</span>
                {([
                  ["Zoom in", ZoomIn, () => boardControlsRef.current?.zoomIn()],
                  ["Zoom out", ZoomOut, () => boardControlsRef.current?.zoomOut()],
                  ["Show whole board", Maximize, () => boardControlsRef.current?.showWholeBoard()],
                  ["Center on my player", LocateFixed, () => boardControlsRef.current?.centerOnPlayer()],
                ] as const).map(([label, Icon, action]) => (
                  <button
                    key={label}
                    type="button"
                    aria-label={label}
                    title={label}
                    disabled={!boardControlsReady}
                    onClick={action}
                    className="flex h-10 w-10 items-center justify-center rounded-md bg-slate-800 text-cyan-400 transition-colors hover:bg-slate-700 hover:text-cyan-300 disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300"
                  >
                    <Icon size={18} aria-hidden="true" />
                  </button>
                ))}
              </div>
              {desktopPlayers}
              <div className="mt-3 shrink-0">
                <ActiveProgramBar {...programProps} rail />
              </div>
              <div
                role="tablist"
                aria-label="Game panels"
                data-testid="circle-bar"
                data-tutorial-target="circle-bar"
                onKeyDown={onRailTabKeyDown}
                className="mt-4 flex shrink-0 gap-2"
              >
                {circleButtons.filter((button) => button.id !== "players").map((button) => {
                  const selected = selectedPanel === button.id;
                  return (
                    <button
                      key={button.id}
                      ref={(el) => { circleButtonRefs.current[button.id] = el; }}
                      type="button"
                      role="tab"
                      id={`arena-tab-${button.id}`}
                      aria-selected={selected}
                      aria-controls={button.id === "program" ? "program-commands-sheet" : `arena-panel-${button.id}`}
                      tabIndex={selected ? 0 : -1}
                      onClick={() => togglePanel(button.id)}
                      aria-label={button.ariaLabel}
                      data-tutorial-target={button.tutorialTarget}
                      data-testid={`circle-${button.id}`}
                      className={`relative min-w-0 flex-1 rounded-full px-2 py-2.5 text-xs font-black uppercase tracking-wider transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300 focus-visible:ring-offset-2 focus-visible:ring-offset-slate-950 ${
                        selected
                          ? "bg-cyan-400 text-slate-950"
                          : "bg-slate-800/90 text-slate-200 hover:bg-slate-700 hover:text-white"
                      }`}
                    >
                      {button.label}{" "}
                      {panelBadge(button)}
                    </button>
                  );
                })}
              </div>
              <section
                id={selectedPanel === "program" ? "program-commands-sheet" : `arena-panel-${selectedPanel}`}
                data-testid={`arena-panel-${selectedPanel}`}
                role="tabpanel"
                aria-labelledby={`arena-tab-${selectedPanel}`}
                aria-label={panelTitles[selectedPanel]}
                tabIndex={0}
                className="mt-4 min-h-0 flex-1 overflow-y-auto overscroll-contain pb-4 pr-1 [touch-action:pan-y] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300"
              >
                <div data-testid="panel-content">
                  {panelContent(selectedPanel)}
                </div>
              </section>
              <div className="shrink-0 pb-5 pt-3">
                {isReplaying && !isSkipping ? (
                  <button
                    type="button"
                    data-testid="rail-skip-playback"
                    onClick={() => { track("playback_skipped", { mode: analyticsMode, turn: battle.turnCount }); setIsSkipping(true); }}
                    aria-label="Skip playback"
                    className="flex w-full flex-col items-center justify-center gap-0.5 rounded-xl bg-cyan-400 px-6 py-3 text-slate-950 shadow-lg transition-colors hover:bg-cyan-300 active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-200 focus-visible:ring-offset-2 focus-visible:ring-offset-slate-950"
                  >
                    <span className="text-base font-black uppercase tracking-widest">Skip Playback</span>
                    <span className="text-[11px] font-bold opacity-80">Jump to the result of turn {battle.turnCount}</span>
                  </button>
                ) : (
                  <LockProgramButton {...programProps} rail />
                )}
              </div>
            </div>
          </aside>
        );
      })()}
      {!isDesktop && renderedPanel && (
        <section
          id={renderedPanel === "program" ? "program-commands-sheet" : `arena-panel-${renderedPanel}`}
          data-testid={`arena-panel-${renderedPanel}`}
          role="region"
          aria-label={panelTitles[renderedPanel]}
          data-panel-state={closingPanel ? "closing" : panelInstant ? "instant" : "open"}
          style={renderedPanel === "settings" ? undefined : { borderTopLeftRadius: "var(--theme-panel-radius, 1.5rem)", borderTopRightRadius: "var(--theme-panel-radius, 1.5rem)", boxShadow: "var(--theme-panel-shadow, 0 -18px 50px rgba(0,0,0,0.55))" }}
          className={`${renderedPanel === "settings"
            ? "absolute inset-0 z-50 flex flex-col bg-slate-950"
            : "absolute inset-x-0 bottom-0 z-50 flex max-h-[72dvh] flex-col border-t border-slate-700 bg-slate-950"} ${closingPanel ? "arena-panel-close" : panelInstant ? "" : "arena-panel-open"}`}
        >
          {renderedPanel === "settings" && (
          <div className={`flex flex-shrink-0 items-center px-4 pb-2 ${renderedPanel === "settings" ? "pt-[calc(0.5rem+env(safe-area-inset-top))]" : "pt-3"}`}>
            <h2 className="min-w-0 flex-1 truncate text-base font-black uppercase tracking-widest text-slate-100">
              {gameName || (isMultiplayer ? "Multiplayer game" : "Arcade")}
            </h2>
          </div>
          )}
          <div data-testid="panel-content" className={`min-h-0 flex-1 overflow-y-auto overscroll-contain [touch-action:pan-y] px-4 pb-[calc(4.25rem+env(safe-area-inset-bottom))] sm:pb-[calc(5.75rem+env(safe-area-inset-bottom))] ${renderedPanel === "settings" ? "" : "pt-3"}`}>
          {panelContent(renderedPanel)}
          </div>
        </section>
      )}
      {!isDesktop && (
      <nav
        aria-label="Game panels"
        data-testid="circle-bar"
        data-tutorial-target="circle-bar"
        className="pointer-events-none absolute inset-x-0 bottom-0 z-[60] flex w-full items-end justify-center gap-3 bg-transparent px-2 pb-[env(safe-area-inset-bottom)] pt-0 sm:gap-5 lg:px-6 lg:pb-[calc(1rem+env(safe-area-inset-bottom))] [&_button]:pointer-events-auto"
      >
        {circleButtons.map((button) => {
          const open = activePanel === button.id;
          return (
            <button
              key={button.id}
              ref={(el) => { circleButtonRefs.current[button.id] = el; }}
              type="button"
              onClick={() => togglePanel(button.id)}
              aria-label={open ? `Close ${button.label.toLowerCase()} panel` : button.ariaLabel}
              aria-expanded={open}
              aria-controls={button.id === "program" ? "program-commands-sheet" : `arena-panel-${button.id}`}
              data-tutorial-target={button.tutorialTarget}
              data-testid={`circle-${button.id}`}
              className={`relative flex h-14 w-14 shrink-0 flex-col items-center justify-center gap-0.5 rounded-full border-2 shadow-lg transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300 focus-visible:ring-offset-2 focus-visible:ring-offset-slate-950 active:scale-95 sm:h-14 sm:w-14 ${
                open
                  ? "border-red-300 bg-red-600 text-white hover:bg-red-500"
                  : "border-slate-700 bg-slate-900 text-slate-300 hover:border-slate-500 hover:bg-slate-800 hover:text-white"
              }`}
            >
              {open ? <X size={24} aria-hidden="true" data-testid="circle-close-icon" /> : button.icon}
              <span className="text-[8px] font-black uppercase leading-none tracking-wide sm:text-[9px]">
                {open ? "Close" : button.label}
              </span>{" "}
              {panelBadge(button)}
            </button>
          );
        })}
      </nav>
      )}
      {!portalMode && showAd && <AdOverlay onClose={handleCloseAd} isPremium={user?.isPremiumUser} />}
      <PostGameSurveyModal isOpen={!portalMode && showSurvey} onClose={() => setShowSurvey(false)} surveyId="post_first_game" />
      <Modal
        isOpen={showGameInfo}
        onClose={() => setShowGameInfo(false)}
        title="Game Info"
        className="max-w-lg max-h-[85vh]"
      >
        {gameInfoContent}
      </Modal>
      {tutorialStep !== null && tutorialStep !== undefined && onTutorialClose && (
        <TutorialOverlay
          onClose={onTutorialClose}
          initialStep={tutorialStep}
          onStepChange={handleTutorialStepChange}
          hidden={isReplaying || battle.phase === "EXECUTION"}
          desktopRail={isDesktop}
          battleState={{
            turnCount: battle.turnCount,
            playerCoins: battle.playerRobot.coins,
            coinsToWin: battle.coinsToWin,
          }}
        />
      )}
      <Modal
        isOpen={showMobileIntel}
        onClose={() => setShowMobileIntel(false)}
        title="Intel"
        className="max-w-lg max-h-[85vh]"
      >
        <div className="p-4 overflow-y-auto max-h-[calc(85vh-4rem)]">
          <HazardIntelContent turnSequencing={battle.turnSequencing} specialMoves={battle.specialMoves} cardHandSize={battle.cardHandSize} enabledCards={battle.enabledCards} />
        </div>
      </Modal>
    </div>
  );
};

export default BattleArena;
