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
} from "../game/utils";
import { getEnemyMove } from "../../services/geminiService";
import {
  User,
  Cpu,
  Zap,
  Logs,
  LogOut,
  Menu,
  ChevronDown,
  ChevronUp,
  X,
  Volume2,
  VolumeX,
} from "lucide-react";
import { useAuth } from "../contexts/AuthContext";
import { toast } from "sonner";
import ScoreDisplay from "./ScoreDisplay";
import ChallengeButton from "./ChallengeButton";
import PlayerCard from "./PlayerCard";
import { getLocalPatternStyle, getLocalPresetPattern, getLocalRobotShape } from "../profile/presetStorage";
import { getBotProfile } from "../game/bots";
import { Log } from "./Log";
import { ProgramCommands } from "./ProgramCommands";
import { FieldStatus } from "./FieldStatus";
import { BattleStatus } from "./BattleStatus";
import { Accordion } from "./common/Accordion.tsx";
import { HazardIntelContent } from "./HazardIntelContent";
import AdOverlay from "./AdOverlay";
import { executeTurn as simExecuteTurn } from "../game/rules";
import { normalizeSpecialMoves, commandLimitFor, specialMovesLabel } from "../game/specials";
import { cardHandLabel, cleanHand, isCardCommand, normalizeCardHandSize } from "../game/cards";
import { useGamePlayback } from "../hooks/useGamePlayback";
import { pushToDataLayer } from "../utils/gtm";
import GameBoard from "./game/GameBoard";
import PostGameSurveyModal from "./PostGameSurveyModal.tsx";
import FeedbackButton from "./FeedbackButton.tsx";
import Modal from "./common/Modal";
import { buildRoundEvents, selectBotSpeaker, personalityForBot, botSpeechDurationMs } from "../game/botSpeech";
import { generateBotLine, isBotSpeechEnabled } from "../services/botSpeechModel";
import { TUTORIAL_BOT_PROGRAMS } from "../game/tutorial";
import { TutorialOverlay, parseTutorialStep } from "./TutorialOverlay";
import { bucketSeconds, hazardOutcomeProps, programCompositionProps, track, trackOncePerPageLoad } from "../analytics";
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
}) => {
  const { token, logout, user, isAuthenticated } = useAuth();
  const navigate = useNavigate();

  const [showMobileIntel, setShowMobileIntel] = useState(false);
  const [showGameInfo, setShowGameInfo] = useState(false);
  const [showMobileControls, setShowMobileControls] = useState(false);
  // Mobile player list starts closed so the board gets the space;
  // the desktop sidebar Players accordion stays open by default.
  const [playersExpanded, setPlayersExpanded] = useState(false);
  const [programPanelOpen, setProgramPanelOpen] = useState(true);
  // Polytopia-style experiment: the desktop sidebar is an overlay
  // drawer on the right edge, closed by default, so the board
  // owns the full width. Compact status/player chips live on the
  // top edge instead.
  const [panelOpen, setPanelOpen] = useState(false);
  // Desktop puts turn/phase/auto-skip in the sidebar instead of a
  // header bar above the board; render each control in one place.
  const [isDesktop, setIsDesktop] = useState(
    () => typeof window !== "undefined" && !!window.matchMedia?.("(min-width: 1024px)").matches
  );
  React.useEffect(() => {
    const mq = window.matchMedia?.("(min-width: 1024px)");
    if (!mq) return;
    const onChange = () => setIsDesktop(mq.matches);
    onChange();
    mq.addEventListener?.("change", onChange);
    return () => mq.removeEventListener?.("change", onChange);
  }, []);
  const playersToggleRef = React.useRef<HTMLButtonElement>(null);
  const mobileControlsButtonRef = React.useRef<HTMLButtonElement>(null);
  const mobileControlsMenuRef = React.useRef<HTMLDivElement>(null);
  // Close the mobile playback-controls menu on Escape or outside tap.
  React.useEffect(() => {
    if (!showMobileControls) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setShowMobileControls(false);
        mobileControlsButtonRef.current?.focus();
      }
    };
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Node;
      if (
        !mobileControlsMenuRef.current?.contains(target) &&
        !mobileControlsButtonRef.current?.contains(target)
      ) {
        setShowMobileControls(false);
      }
    };
    document.addEventListener("keydown", onKeyDown);
    document.addEventListener("pointerdown", onPointerDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("pointerdown", onPointerDown);
    };
  }, [showMobileControls]);
  const [activeTile, setActiveTile] = useState<Position | null>(null);
  const [isAlwaysSkip, setIsAlwaysSkip] = useState(() => {
    const stored = localStorage.getItem("always_skip_playback");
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

  const [coinEffects, setCoinEffects] = useState<{ id: string; pos: Position }[]>([]);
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
  const triggerCoinAnimation = (pos: Position) => {
    const id = Math.random().toString(36);
    setCoinEffects((prev) => [...prev, { id, pos }]);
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
    onHazardEncounter: (type, activeId) => {
      pushToDataLayer({
        event: "hazard_encountered",
        hazard_type: type,
        robot_id: activeId,
        gameId: gameId || "arcade",
        turnNumber: battle?.turnCount,
      });
    },
    onReplayComplete: (finalState) => {
      const adsEnabled = import.meta.env.VITE_ADS_ENABLED === "true";
      const shouldShowAd = adsEnabled && !user?.isPremiumUser && finalState.turnCount - lastAdTurnRef.current >= 3;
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
    if (!isMultiplayer || currentViewTurn !== -1) return;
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
          await playTurnExecution(executionLog, serverBattle, setBattle);
          track("playback_completed", { mode: "multiplayer", turn: turnFromServer - 1, skipped: isSkipping });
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
  }, [serverBattle?.turnCount, executionLog, currentViewTurn, hasLockedMoves, history]);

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
  const [rematchBusy, setRematchBusy] = useState(false);
  // Draft autosave: programmed-but-not-locked moves survive reload /
  // tab close. Keyed by game + turn; cleared on lock-in (queue reset)
  // and when the turn advances (stale key simply never restores).
  const draftKey = gameId ? `robits-draft-${gameId}-${battle.turnCount}` : null;
  const draftRestoredFor = React.useRef<string | null>(null);
  React.useEffect(() => {
    if (!draftKey || draftRestoredFor.current === draftKey) return;
    draftRestoredFor.current = draftKey;
    if (lockedMoves && lockedMoves.length > 0) return;
    try {
      const raw = localStorage.getItem(draftKey);
      if (raw) {
        const parsed = JSON.parse(raw);
        const specials = normalizeSpecialMoves(battle.specialMoves);
        const validTypes = new Set<string>([
          CommandType.MOVE_FORWARD, CommandType.TURN_LEFT,
          CommandType.TURN_RIGHT, CommandType.STAY, ...specials,
        ]);
        // Drafts are a bare queue (legacy) or {queue, cardTrashId}.
        const draftQueue = Array.isArray(parsed) ? parsed : parsed?.queue;
        const draftTrash = Array.isArray(parsed) ? null : parsed?.cardTrashId;
        const hand = cleanHand(battle.playerRobot.cardHand);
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
        localStorage.setItem(draftKey, JSON.stringify({ queue: commandQueue, cardTrashId }));
      } else localStorage.removeItem(draftKey);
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
  const handleTutorialStepChange = React.useCallback((step: number, queue: CommandType[]) => {
    setCommandQueue(queue.map((type, i) => ({ id: `tutorial-${step}-${i}`, type })));
    try {
      const url = new URL(window.location.href);
      if (url.searchParams.get("tutorial") !== String(step)) {
        url.searchParams.set("tutorial", String(step));
        window.history.replaceState(window.history.state, "", url);
      }
    } catch { /* URL state is best-effort */ }
  }, []);

  const executeTurn = async () => {
    if (battle.phase !== "PROGRAMMING" || battle.turn !== Team.PLAYER) return;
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
    track("playback_started", { mode: analyticsMode, turn: battle.turnCount, auto_skip: isAlwaysSkip });
    await playTurnExecution(liveSnapshots, displayFinalState, setBattle);
    track("playback_completed", { mode: analyticsMode, turn: battle.turnCount, skipped: isSkipping });
    setServerBattle(displayFinalState);
  };

  const winningRobot = battle ? [battle.playerRobot, ...battle.enemies].find((r) => r.coins >= (battle.coinsToWin || COINS_TO_WIN)) : null;
  const handleTileClick = (pos: Position) => {
    if (activeTile && isSamePos(activeTile, pos)) setActiveTile(null);
    else setActiveTile(pos);
  };

  if (!battle) {
    return <div className="h-full min-h-0 flex items-center justify-center bg-[#020617] text-cyan-400 font-orbitron font-black uppercase tracking-widest animate-pulse">Establishing Tactical Link...</div>;
  }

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
        onChange={(e) => { setIsAlwaysSkip(e.target.checked); localStorage.setItem("always_skip_playback", String(e.target.checked)); track("settings_changed", { setting: "auto_skip_playback", enabled: e.target.checked, surface: "in_game" }); }}
      />
      <span className="text-[9px] font-bold text-slate-400 uppercase">Auto-Skip</span>
      <span className="relative inline-flex h-6 w-11 shrink-0 rounded-full bg-slate-800 transition-colors after:absolute after:left-[2px] after:top-[2px] after:h-5 after:w-5 after:rounded-full after:border after:border-gray-300 after:bg-white after:transition-transform peer-checked:bg-cyan-600 peer-checked:after:translate-x-full peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-cyan-400" />
    </label>
  );
  const muteToggle = (
    <button
      type="button"
      aria-label={isMuted ? "Unmute sounds" : "Mute sounds"}
      aria-pressed={isMuted}
      title={isMuted ? "Unmute sounds" : "Mute sounds"}
      onClick={() => { const next = !isMuted; setIsMuted(next); setSoundMuted(next); track("settings_changed", { setting: "sound_muted", enabled: next, surface: "in_game" }); }}
      className="flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center gap-1.5 rounded px-2 text-cyan-400 hover:bg-slate-700"
    >
      {isMuted ? <VolumeX size={16} aria-hidden="true" /> : <Volume2 size={16} aria-hidden="true" />}
      <span className="text-[9px] font-bold text-slate-400 uppercase">{isMuted ? "Muted" : "Sound"}</span>
    </button>
  );
  const skipOrAuto = isAlwaysSkip ? (
    (battle.phase === "PROGRAMMING" || isReplaying) && (
      <span className="shrink-0 rounded bg-slate-800 px-2 py-1 text-[9px] font-black uppercase tracking-widest text-cyan-300" role="status">
        Auto skip enabled
      </span>
    )
  ) : isReplaying && !isSkipping ? (
    <button
      type="button"
      onClick={() => { track("playback_skipped", { mode: analyticsMode, turn: battle.turnCount }); setIsSkipping(true); }}
      aria-label="Skip playback"
      className="shrink-0 rounded bg-cyan-500 px-3 py-1 text-[9px] font-black uppercase tracking-widest text-slate-950 hover:bg-cyan-400"
    >
      Skip
    </button>
  ) : null;

  return (
    <div className="h-full min-h-0 w-full max-w-full bg-[#020617] flex flex-col items-center justify-between p-0 font-rajdhani overflow-hidden relative">
      <div className="sr-only" role="status" aria-live="polite" data-testid="turn-results">
        {(() => {
          const last = history && history.length ? history[history.length - 1] : null;
          const snaps = last?.executionLog || executionLog || [];
          const final = snaps.length ? snaps[snaps.length - 1] : null;
          if (!final || battle.turnCount <= 1) return "";
          const robots = (final.robots || []).map((r: any) =>
            `${r.name} at column ${r.position.x + 1}, row ${r.position.y + 1}, facing ${["North", "East", "South", "West"][r.facing]}, with ${r.coins} coins${r.drainedSlots ? `, blast-drained ${r.drainedSlots} slot${r.drainedSlots > 1 ? "s" : ""} this turn` : ""}`).join("; ");
          const specials = snaps.filter((s: any) => s.effect).map((s: any) => s.reason).join(". ");
          return `Turn ${battle.turnCount - 1} results: ${specials ? specials + ". " : ""}${robots}. Coins on board: ${(final.coins || []).length}. Now programming turn ${battle.turnCount}.`;
        })()}
      </div>
      <div className="sr-only" role="status" aria-live="polite">
        {`Turn ${battle.turnCount}. Phase: ${battle.phase === "WAITING" ? "waiting for other operators" : battle.phase.toLowerCase()}. Your robit is at column ${battle.playerRobot.position.x + 1}, row ${battle.playerRobot.position.y + 1}, facing ${["North", "East", "South", "West"][battle.playerRobot.facing]}, with ${battle.playerRobot.coins} coins.`}
      </div>
      <div className="relative w-full max-w-none flex-grow min-h-0 overflow-hidden">
        <div className="flex flex-col gap-1 h-full min-h-0 overflow-hidden relative">
          {!isDesktop && (
          <div className="relative z-50 flex-shrink-0">
            {/* One larger mobile row: the Players toggle houses the
                turn/phase, skip, Exit, and the hamburger menu that
                used to sit in a separate header row below it. */}
            <div data-testid="arena-header" className="relative z-50 flex flex-nowrap items-center gap-1.5 bg-slate-900/80 px-1.5 py-1 rounded-none border-y border-slate-800 backdrop-blur-sm">
              <button
                ref={playersToggleRef}
                type="button"
                onClick={() => { track("sidebar_section_toggled", { section: "players", open: !playersExpanded, surface: "mobile" }); setPlayersExpanded((v) => !v); }}
                aria-expanded={playersExpanded}
                aria-controls="mobile-players-panel"
                data-tutorial-target="players-toggle"
                aria-label={playersExpanded ? "Players: collapse player list" : "Players: expand player list"}
                className="flex min-h-[44px] shrink-0 items-center gap-1.5 rounded px-2.5 py-2 text-left text-sm font-black uppercase tracking-widest text-cyan-400 hover:bg-slate-800"
              >
                {playersExpanded ? <ChevronUp size={18} aria-hidden="true" /> : <ChevronDown size={18} aria-hidden="true" />}
                Players
              </button>
              <div className="flex min-w-0 items-center gap-1.5">
                <Zap size={14} className={isSkipping ? "text-slate-500" : "text-cyan-400"} />
                <span className="min-w-0 flex-1 text-[10px] leading-tight font-black text-slate-400 uppercase tracking-wide" data-testid="turn-phase">{turnPhaseText}</span>
              </div>
              <span className="flex shrink-0">{skipOrAuto}</span>
              <button
                type="button"
                onClick={onQuit}
                aria-label="Exit"
                title="Exit"
                className="flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded bg-transparent p-2.5 text-red-400"
              >
                <LogOut size={16} aria-hidden="true" />
              </button>
              <button
                ref={mobileControlsButtonRef}
                type="button"
                onClick={() => setShowMobileControls((v) => !v)}
                aria-expanded={showMobileControls}
                aria-controls="arena-secondary-controls"
                aria-label="Playback controls"
                className="flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded p-2.5 text-cyan-400 hover:bg-slate-700"
              >
                <Menu size={20} aria-hidden="true" />
              </button>
              <div
                ref={mobileControlsMenuRef}
                id="arena-secondary-controls"
                className={`${showMobileControls ? "flex" : "hidden"} absolute right-1 top-full z-50 mt-1 flex-col items-stretch gap-3 rounded border border-slate-700 bg-slate-900 p-3 shadow-2xl`}
              >
                <button
                  type="button"
                  onClick={() => { setShowMobileControls(false); setShowGameInfo(true); track("game_info_opened", { surface: "mobile_modal", mode: analyticsMode }); }}
                  className="px-3 py-1 rounded text-[9px] font-black uppercase bg-slate-800 text-cyan-400"
                >
                  Game Info
                </button>
                <button
                  type="button"
                  onClick={() => { setShowMobileControls(false); setShowMobileIntel(true); track("intel_opened", { surface: "mobile_modal", mode: analyticsMode }); }}
                  className="px-3 py-1 rounded text-[9px] font-black uppercase bg-slate-800 text-cyan-400"
                >
                  Intel
                </button>
                {autoSkipToggle}
                {muteToggle}
              </div>
            </div>
            <div id="mobile-players-panel" className={playersExpanded ? "absolute inset-x-0 top-full z-40 max-h-[60dvh] overflow-y-auto bg-slate-900/95 backdrop-blur-sm shadow-2xl" : "hidden"}>
              <ScoreDisplay linkProfiles battle={displayBattle} playerLockStatus={playerLockStatus} activePlayerId={activeReplayId || undefined} programmedMoves={lastProgrammedMoves} currentCommandIndex={currentCommandIndex} completedPlayerIds={completedPlayerIds} executedMoveCounts={executedMoveCounts} />
              <div className="flex items-center justify-between gap-2 px-2 py-1">
                <span className="text-[10px] font-black uppercase tracking-widest text-slate-300" role="status">
                  {(() => {
                    const robots = [displayBattle.playerRobot, ...displayBattle.enemies];
                    const top = Math.max(...robots.map((r) => r.coins));
                    const leaders = robots.filter((r) => r.coins === top);
                    return leaders.length === 1 ? `${leaders[0].name} is winning` : "Tie for 1st";
                  })()}
                </span>
                <button
                  type="button"
                  onClick={() => { setPlayersExpanded(false); playersToggleRef.current?.focus(); }}
                  data-tutorial-target="players-toggle"
                  aria-label="Close players"
                  className="flex min-h-[36px] min-w-[36px] shrink-0 items-center justify-center rounded bg-slate-800 p-1.5 text-cyan-400 hover:bg-slate-700"
                >
                  <X size={16} aria-hidden="true" />
                </button>
              </div>
            </div>
          </div>
          )}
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
            programPanelOpen={programPanelOpen}
          />
        </div>
        {isDesktop && (
          <div data-testid="arena-topbar" className="absolute left-2 right-2 top-2 z-40 flex items-start gap-2 pointer-events-none">
            <div className="pointer-events-auto flex min-w-0 max-w-[44vw] items-center gap-2 rounded-full border border-slate-700/70 bg-slate-900/85 py-1 pl-3 pr-2 shadow-lg backdrop-blur-sm">
              <Zap size={14} className={isSkipping ? "shrink-0 text-slate-500" : "shrink-0 text-cyan-400"} />
              <span className="whitespace-nowrap text-[10px] font-black uppercase tracking-widest text-slate-300" data-testid="turn-phase">{turnPhaseText}</span>
              <span className="hidden xl:flex">{skipOrAuto}</span>
              <ul aria-label="Players and coins" className="flex min-w-0 items-center gap-1 overflow-x-auto">
                {[displayBattle.playerRobot, ...displayBattle.enemies].map((robot: any) => (
                  <li key={robot.id} title={`${robot.name}: ${robot.coins} of ${battle.coinsToWin || COINS_TO_WIN} coins${robot.isBot ? " (bot)" : ""}`} className="flex shrink-0 items-center gap-1 rounded-full bg-slate-800/90 px-2 py-0.5 text-[10px] font-bold text-slate-200">
                    <span aria-hidden="true" className="h-2 w-2 rounded-full" style={{ backgroundColor: robot.color || "#22d3ee" }} />
                    <span className="max-w-[7rem] truncate">{robot.name}</span>
                    <span aria-label={`${robot.coins} coins`}>{robot.coins}</span>
                  </li>
                ))}
              </ul>
            </div>
            <span className="flex-1" />
            <div className="pointer-events-auto flex items-center gap-1 rounded-full border border-slate-700/70 bg-slate-900/85 p-1 shadow-lg backdrop-blur-sm">
              <button type="button" onClick={onQuit} aria-label="Exit" title="Exit" className="flex min-h-[36px] min-w-[36px] items-center justify-center rounded-full text-red-400 hover:bg-slate-800">
                <LogOut size={16} aria-hidden="true" />
              </button>
              <button type="button" onClick={() => { track("sidebar_section_toggled", { section: "panel", open: !panelOpen, surface: "desktop" }); setPanelOpen((v) => !v); }} aria-expanded={panelOpen} aria-controls="arena-panel" aria-label={panelOpen ? "Close game panel" : "Open game panel"} title="Players, intel, log" className="flex min-h-[36px] min-w-[36px] items-center justify-center rounded-full text-cyan-400 hover:bg-slate-800">
                {panelOpen ? <X size={18} aria-hidden="true" /> : <Menu size={18} aria-hidden="true" />}
              </button>
            </div>
          </div>
        )}
        {isDesktop && (
        <div id="arena-panel" data-testid="arena-sidebar" aria-label="Game panel" className={`${panelOpen ? "flex" : "hidden"} absolute bottom-2 right-2 top-16 z-40 w-[min(340px,calc(100vw-1rem))] flex-col gap-2 overflow-y-auto overscroll-contain rounded-xl border border-slate-700/70 bg-slate-950/90 p-2 shadow-2xl backdrop-blur-md`}>
          <div className="bg-slate-900 border border-slate-800 rounded-lg p-3 space-y-3 shadow-lg flex-shrink-0">
             <h2 data-testid="arena-game-title" className="break-words text-sm font-black uppercase tracking-widest text-slate-200">{gameName || (isMultiplayer ? "Multiplayer game" : "Arcade")}</h2>
             <div className="flex items-center gap-2">
               <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest">{turnPhaseText}</span>
               <span className="ml-auto flex">{skipOrAuto}</span>
             </div>
             <div className="flex items-center justify-between gap-2">
               {autoSkipToggle}
               {muteToggle}
             </div>
             <button onClick={onQuit} className="btn-danger flex items-center gap-3 px-3 py-2 rounded text-sm font-bold w-full"><LogOut size={14} /> EXIT TO MENU</button>
             <FeedbackButton variant="sidebar" gameId={gameId || "arcade"} />
          </div>
          {(
          <Accordion title="Players" icon={<User size={14} />} defaultOpen={true} tutorialTarget="players-toggle">
            <ScoreDisplay variant="stacked" linkProfiles battle={displayBattle} playerLockStatus={playerLockStatus} activePlayerId={activeReplayId || undefined} programmedMoves={lastProgrammedMoves} currentCommandIndex={currentCommandIndex} completedPlayerIds={completedPlayerIds} executedMoveCounts={executedMoveCounts} />
          </Accordion>
          )}
          <Accordion title="Game Info" icon={<Zap size={14} />} defaultOpen={true}>
            <dl className="grid grid-cols-2 gap-x-3 gap-y-1.5 text-sm text-slate-300">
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
              <dt className="font-bold text-slate-400">Special moves</dt>
              <dd>{specialMovesLabel(battle.specialMoves)}</dd>
              <dt className="font-bold text-slate-400">Cards</dt>
              <dd>{cardHandLabel(battle.cardHandSize)}</dd>
              <dt className="font-bold text-slate-400">Turn order</dt>
              <dd>Interleaved: slot 1 for every robit in player order, then slot 2, and so on.</dd>
              <dt className="font-bold text-slate-400">Hazards</dt>
              <dd>{battle.hazards.length === 0 ? "None" : [...new Set(battle.hazards.map((h) => h.type.toLowerCase().replaceAll("_", " ")))].join(", ")}</dd>
            </dl>
            <h3 className="font-black uppercase tracking-widest text-slate-400 text-xs mt-3 mb-2">Special timing</h3>
            <ul className="list-disc pl-5 space-y-1 text-sm text-slate-300">
              <li>Shoot: the bullet enters the next tile when fired, then advances one tile at the start of each following round, across turns, until it hits a robit, a wall, or the edge. A hit robit loses 1 coin only and is never pushed; moving onto a bullet also costs 1 coin only. A bullet that runs into another bullet pushes it, and any contiguous chain of bullets, one tile in its direction; pushed bullets keep their own direction, and a wall or the edge behind the chain stops the chain. Your own bullet never hits you.</li>
              <li>Laser: instant beam until a wall stops it, done immediately.</li>
              <li>Shield: up for the rest of the turn, blocks exactly one hit, then drops. It must already be up when a bullet arrives.</li>
              <li>Mine: placed hidden on your tile, not on a coin spawner. Only you see its marker; placement is shown during execution, then it hides again, and an explosion reveals it. It is inactive while you stand on it and arms when you leave; after that the next robit to land there, including you, loses 1 coin and the mine is spent.</li>
              <li>Blast: shocks the 8 tiles around you; robits hit program one fewer slot next turn.</li>
              <li>Cards: your hand is private. Play any number of cards, each taking one of your register slots, and/or trash one (its type stays private). Hands refill after the turn.</li>
              <li>Cards: your hand is private. Play any number of cards, each taking one of your register slots, and/or trash one (its type stays private). Hands refill after the turn.</li>
            </ul>
            <h3 className="font-black uppercase tracking-widest text-slate-400 text-xs mt-3 mb-2">Players</h3>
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
          </Accordion>
          <Accordion title="Intel" icon={<Cpu size={14} />} defaultOpen={true}><HazardIntelContent turnSequencing={battle.turnSequencing} specialMoves={battle.specialMoves} cardHandSize={battle.cardHandSize} /></Accordion>
          <Accordion title="Field Status" icon={<User size={14} />} defaultOpen={true}><FieldStatus battle={battle} /></Accordion>
          <Accordion title="Log" icon={<Logs size={14} />} defaultOpen={true}><Log battle={battle} executionLog={executionLog} history={history?.length ? history : localExecutionHistory} /></Accordion>
        </div>
        )}
      </div>
      {challengeTarget && !winningRobot && (
        <div className="w-full max-w-none flex-shrink-0 mt-1 lg:mt-2 bg-slate-900 border border-cyan-800 rounded-xl px-4 py-2 flex flex-wrap items-center gap-3" role="status">
          <span className="font-orbitron font-black text-cyan-300 uppercase tracking-widest text-xs">
            Challenge target: beat {challengeTarget.score} coins
          </span>
          <span className="text-slate-400 text-xs">
            Set by {challengeTarget.challengerName}. You have {battle.playerRobot.coins} coins.
          </span>
        </div>
      )}
      {winningRobot && (isMultiplayer ? !!gameId : tutorialStep === null || tutorialStep === undefined) && (() => { if (isMultiplayer) trackOncePerPageLoad("rematch-offered", "rematch_offered", { mode: "multiplayer", won: winningRobot.id === battle.playerRobot.id, turns: battle.turnCount }); return true; })() && (
        <div className="w-full max-w-none flex-shrink-0 mt-1 lg:mt-2 bg-slate-900 border border-fuchsia-800 rounded-xl p-4 flex flex-wrap items-center gap-3" role="status">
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
          <ChallengeButton
            kind={isMultiplayer ? "multiplayer" : "arcade"}
            battle={isMultiplayer ? undefined : battle}
            gameId={isMultiplayer ? (numericGameId ?? gameId) : undefined}
            reshared={!!challengeReshared}
          />
          <span className="text-slate-400 text-xs">
            {isMultiplayer
              ? "Play again invites everyone from this game. Challenge someone sends a link with this result."
              : "Challenge someone sends a link with this board and your score to beat."}
          </span>
        </div>
      )}
      {lockError && (
        <div role="alert" aria-live="assertive" className="w-full max-w-none flex-shrink-0 mt-1 lg:mt-2 bg-red-950/60 border border-red-500/60 text-red-200 rounded-lg px-4 py-2 text-sm font-bold">
          {lockError} Your queued program was kept.
        </div>
      )}
      {gameStatus !== "completed" && <ProgramCommands playerLockStatus={playerLockStatus} commandQueue={commandQueue} setCommandQueue={setCommandQueue} addToQueue={addToQueue} executeTurn={executeTurn} battle={battle} isGameOver={!!winningRobot} lockedMoves={lockedMoves} lockedCardTrashId={lockedCardTrashId} cardTrashId={cardTrashId} setCardTrashId={setCardTrashId} addCardToQueue={addCardToQueue} lastProgrammedMoves={lastProgrammedMoves[battle.playerRobot.id]} isMultiplayer={isMultiplayer} isPending={isPending} onExpandedChange={setProgramPanelOpen} onProgramEdit={(action: string, count: number) => { if (action === "clear") programEditsRef.current.clears += 1; if (action === "remove") programEditsRef.current.removes += count; }} />}
      {showAd && <AdOverlay onClose={handleCloseAd} isPremium={user?.isPremiumUser} />}
      <PostGameSurveyModal isOpen={showSurvey} onClose={() => setShowSurvey(false)} surveyId="post_first_game" />
      <Modal
        isOpen={showGameInfo}
        onClose={() => setShowGameInfo(false)}
        title="Game Info"
        className="max-w-lg max-h-[85vh]"
      >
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
            <dt className="font-bold text-slate-400">Special moves</dt>
            <dd>{specialMovesLabel(battle.specialMoves)}</dd>
            <dt className="font-bold text-slate-400">Cards</dt>
            <dd>{cardHandLabel(battle.cardHandSize)}</dd>
            <dt className="font-bold text-slate-400">Turn order</dt>
            <dd>Interleaved: slot 1 for every robit in player order, then slot 2, and so on.</dd>
            <dt className="font-bold text-slate-400">Hazards</dt>
            <dd>{battle.hazards.length === 0 ? "None" : [...new Set(battle.hazards.map((h) => h.type.toLowerCase().replaceAll("_", " ")))].join(", ")}</dd>
          </dl>
          <div>
            <h3 className="font-black uppercase tracking-widest text-slate-400 text-xs mb-2">Special timing</h3>
            <ul className="list-disc pl-5 space-y-1">
              <li>Shoot: the bullet enters the next tile when fired, then advances one tile at the start of each following round, across turns, until it hits a robit, a wall, or the edge. A hit robit loses 1 coin only and is never pushed; moving onto a bullet also costs 1 coin only. A bullet that runs into another bullet pushes it, and any contiguous chain of bullets, one tile in its direction; pushed bullets keep their own direction, and a wall or the edge behind the chain stops the chain. Your own bullet never hits you.</li>
              <li>Laser: instant beam until a wall stops it, done immediately.</li>
              <li>Shield: up for the rest of the turn, blocks exactly one hit, then drops. It must already be up when a bullet arrives.</li>
              <li>Mine: placed hidden on your tile, not on a coin spawner. Only you see its marker; placement is shown during execution, then it hides again, and an explosion reveals it. It is inactive while you stand on it and arms when you leave; after that the next robit to land there, including you, loses 1 coin and the mine is spent.</li>
              <li>Blast: shocks the 8 tiles around you; robits hit program one fewer slot next turn.</li>
              <li>Cards: your hand is private. Play any number of cards, each taking one of your register slots, and/or trash one (its type stays private). Hands refill after the turn.</li>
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
      </Modal>
      {tutorialStep !== null && tutorialStep !== undefined && onTutorialClose && (
        <TutorialOverlay
          onClose={onTutorialClose}
          initialStep={tutorialStep}
          onStepChange={handleTutorialStepChange}
          hidden={isReplaying || battle.phase === "EXECUTION"}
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
          <HazardIntelContent turnSequencing={battle.turnSequencing} specialMoves={battle.specialMoves} cardHandSize={battle.cardHandSize} />
        </div>
      </Modal>
    </div>
  );
};

export default BattleArena;
