// src/components/GameArena.tsx
import React, { useEffect, useState } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { syncUserWithBackend } from '../services/authService';
import { API_BASE_URL } from '../game/utils';
import { BOT_PROFILES } from '../game/bots';
import BattleArena from './BattleArena';
import { parseTutorialStep } from './TutorialOverlay';
import {
  generateBoardElements,
  getBotStartPositions,
  getFacingTowardCenter,
  getArenaStartPositions,
} from '../game/boardGenerator';
import { TEST_SCENARIOS } from '../game/testScenarios';
import { GRID_SIZE, BOT_CONFIGS, COINS_TO_WIN } from '../game/utils';
import { Team, Direction, BattleState, BotPersonality } from '../types';
import { normalizeSpecialMoves } from '../game/specials';
import { cleanHand, dealHand, normalizeCardHandSize, normalizeEnabledCards, refillHand, resolveEnabledCards } from '../game/cards';
import { GAME_DEFAULTS, MAX_COINS_TO_WIN } from '../game/defaults';
import { createTutorialBattleForStep } from '../game/tutorial';
import {
  loadChallengeBattle,
  loadPendingChallengeBattle,
  type StoredChallengeBattle,
} from '../services/challenge';

const BOT_PERSONALITIES: BotPersonality[] = ['hunter', 'defender', 'balanced'];
import { pushToDataLayer } from '../utils/gtm';
import {
  CONSENT_CHANGE_EVENT,
  analyticsConfigured,
  arcadeCompletion,
  getAnalyticsConsent,
  track as analyticsTrack,
} from '../analytics';
import { isPortalMode, safeStorage } from '../portalMode';

class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { hasError: boolean; error: any }
> {
  constructor(props: any) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error: any) {
    return { hasError: true, error };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="text-red-500 bg-white p-4">
          CRASH: {this.state.error?.message} {JSON.stringify(this.state.error?.stack)}
        </div>
      );
    }
    return this.props.children;
  }
}

const GameArena: React.FC = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const { token, isAuthenticated, user, setUser, isLoading: authLoading } = useAuth();
  const [error, setError] = useState<string | null>(null);
  const [localBattle, setLocalBattle] = useState<BattleState | null>(null);

  // The tutorial query param carries the step index; its presence
  // (any step) means this is the deterministic tutorial game.
  const portalMode = isPortalMode(location.pathname, location.search);
  // Portal embeds suppress analytics entirely.
  const track = (...args: Parameters<typeof analyticsTrack>) => {
    if (!portalMode) analyticsTrack(...args);
  };
  const tutorialStep = portalMode ? null : parseTutorialStep(location.search);
  const isTutorial = tutorialStep !== null;
  const [showTutorial, setShowTutorial] = useState(isTutorial);
  // Arcade challenge mode: /arcade?challenge=<id> plays the cloned
  // setup handed over by the challenge landing page, against the
  // challenger's target score. Progress saves under its own key so
  // it never overwrites the regular arcade campaign.
  const challengeId = portalMode ? null : new URLSearchParams(location.search).get("challenge");
  const [challengeBattle] = useState<StoredChallengeBattle | null>(() =>
    challengeId ? loadChallengeBattle(challengeId) : null
  );
  const isChallenge = !!challengeId && !!challengeBattle;
  const pendingChallenge = !portalMode && new URLSearchParams(location.search).get("pendingChallenge") === "1";
  // A challenge arcade URL without the accepted clone (new device,
  // cleared storage) goes back to the landing page to accept first.
  useEffect(() => {
    if (challengeId && !challengeBattle) {
      navigate(`/challenge/${challengeId}`, { replace: true });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [challengeId]);
  const storageKey = isTutorial ? 'tutorial_arcade_state' : isChallenge ? `challenge_arcade_state_${challengeId}` : !portalMode && isAuthenticated && user?.userId ? `arcade_state_${user.userId}` : 'guest_arcade_state';

  // Signed-in arcade reads robot appearance from the database:
  // refresh the auth copy (and its localStorage cache) on entry
  // so a change made on another device shows here, not a stale
  // device copy. Signed-out arcade uses the device copy.
  useEffect(() => {
    if (portalMode || !isAuthenticated || !token) return;
    let cancelled = false;
    syncUserWithBackend(token)
      .then((data) => { if (!cancelled && data?.user) setUser(data.user); })
      .catch(() => { /* keep the sign-in copy */ });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAuthenticated, token]);

  // --- 1. Scenario Injection (Immediate Priority) ---
  const queryParams = new URLSearchParams(location.search);
  const scenarioName = queryParams.get("scenario");
  const scenario = scenarioName ? TEST_SCENARIOS[scenarioName] : null;

  const createNewState = (botCount: number = 3): BattleState => {
    if (isTutorial) {
      // Deterministic tutorial board: 6x6, one bot, 3 coins to
      // win, fixed hazards/coins. See src/game/tutorial.ts.
      const playerName = !portalMode && isAuthenticated && user?.username ? user.username : "GUEST_OP";
      const playerId = !portalMode && isAuthenticated && user?.userId ? `player-${user.userId}` : "guest-player";
      return createTutorialBattleForStep(tutorialStep ?? 0, playerName, playerId);
    }
    const isTest = queryParams.get("test") === "true";
    const currentGridSize = parseInt(queryParams.get("gridSize") || String(GRID_SIZE));
    const enabledHazardsParam = queryParams.get("enabledHazards");
    const enabledHazards = enabledHazardsParam === null
        ? undefined
        : enabledHazardsParam.split(",").filter(Boolean);
    const { walls, coins, hazards } = generateBoardElements(isTest, currentGridSize, enabledHazards);
    const botStarts = getBotStartPositions(currentGridSize);
    const playerStart = getArenaStartPositions(currentGridSize)[0];
    
    const cardHandSizeParam = queryParams.get("cardHandSize");
    const cardHandSize = cardHandSizeParam === null
        ? GAME_DEFAULTS.cardHandSize
        : normalizeCardHandSize(Number(cardHandSizeParam));
    const enabledCardsParam = queryParams.get("enabledCards");
    // Legacy specialMoves query param translates to card toggles.
    const enabledCards = resolveEnabledCards(
        enabledCardsParam === null ? undefined : enabledCardsParam,
        queryParams.get("specialMoves") ?? undefined
    );
    const botConfigs = BOT_CONFIGS.map((config, i) => ({
        ...config,
        facing: getFacingTowardCenter(botStarts[i], currentGridSize)
    }));

    const enemies = botConfigs.slice(0, botCount).map((config, i) => ({
        id: `bot-${i}`,
        team: Team.ENEMY,
        name: config.name,
        position: botStarts[i],
        facing: config.facing,
        coins: 0,
        currentHp: 100,
        maxHp: 100,
        color: config.color,
        skipCommandFlag: false,
        robotShape: BOT_PROFILES[i % BOT_PROFILES.length].robotShape,
        patternPreset: BOT_PROFILES[i % BOT_PROFILES.length].patternPreset,
        patternBg: BOT_PROFILES[i % BOT_PROFILES.length].patternBg,
        patternFg: BOT_PROFILES[i % BOT_PROFILES.length].patternFg,
        patternScale: BOT_PROFILES[i % BOT_PROFILES.length].patternScale,
        isBot: true,
        botPersonality: BOT_PERSONALITIES[i % BOT_PERSONALITIES.length],
        cardHand: dealHand(cardHandSize, Math.random, enabledCards),
    }));

    const playerName = !portalMode && isAuthenticated && user?.username ? user.username : "GUEST_OP";
    const playerId = !portalMode && isAuthenticated && user?.userId ? `player-${user.userId}` : "guest-player";

    return {
        gridSize: currentGridSize,
        coinsToWin: Math.min(MAX_COINS_TO_WIN, Math.max(1, parseInt(queryParams.get("coinsToWin") || String(COINS_TO_WIN)) || COINS_TO_WIN)),
        turnSequencing: "INTERLEAVED",
        specialMoves: normalizeSpecialMoves(queryParams.get("specialMoves")),
        cardHandSize,
        enabledCards,
        turn: Team.PLAYER,
        phase: "PROGRAMMING",
        isThinking: false,
        isTest,
        walls,
        coins,
        hazards,
        turnCount: 1,
        playerRobot: {
            id: playerId,
            team: Team.PLAYER,
            name: playerName,
            position: playerStart,
            facing: getFacingTowardCenter(playerStart, currentGridSize),
            coins: 0,
            currentHp: 100,
            maxHp: 100,
            color: "cyan",
            skipCommandFlag: false,
            cardHand: dealHand(cardHandSize, Math.random, enabledCards),
        },
        enemies,
    };
  };

  const initNewGame = () => {
    safeStorage.removeItem(`${storageKey}_pending_playback`);
    // Play again inside a challenge replays the cloned setup.
    if (isChallenge && challengeBattle) {
      const fresh = JSON.parse(JSON.stringify(challengeBattle.battle)) as BattleState;
      setLocalBattle(fresh);
      safeStorage.setItem(storageKey, JSON.stringify(fresh));
      track("challenge_match_started", { kind: "arcade", source: challengeBattle.source, target_score: challengeBattle.targetScore, replay: true });
      return;
    }
    const botCount = parseInt(queryParams.get("botCount") || "3");
    const newState = createNewState(botCount);
    setLocalBattle(newState);
    // The tutorial is stateless: never saved, never restored.
    if (!isTutorial) safeStorage.setItem(storageKey, JSON.stringify(newState));
    if (queryParams.get("forceNew") === "true") {
      const params = new URLSearchParams(location.search);
      params.delete("forceNew");
      navigate(
        { pathname: location.pathname, search: params.toString() ? `?${params}` : "" },
        { replace: true }
      );
    }
    if (!isTutorial) track("arcade_started", { bot_count: botCount, authenticated: isAuthenticated, grid_size: newState.gridSize, coins_to_win: newState.coinsToWin, specials_count: normalizeSpecialMoves(newState.specialMoves).length, specials: normalizeSpecialMoves(newState.specialMoves).map((m) => String(m).toLowerCase()).join("+") || "none", hazards_count: newState.hazards.length });
    if (!portalMode) pushToDataLayer({
      event: "game_started",
      game_mode: "arcade",
      gameId: isAuthenticated && user?.userId ? `arcade-${user.userId}` : "guest-session"
    });
  };

  // --- 2. Auth/Init Effect ---
  const tutorialEntryRef = React.useRef<string | null>(null);
  useEffect(() => {
    if (scenario) return;
    // Wait for session restore: initializing while auth is still
    // resolving creates a guest battle (guest robot id/name and
    // guest storage key) for a signed-in player, then re-inits
    // under the account key when auth lands.
    if (authLoading && !portalMode) return;

    // Stateless tutorial: entering /arcade?tutorial=N (including
    // right after finishing, at any step) always derives the
    // battle and overlay from N alone. Any saved tutorial state
    // from an older build is discarded, never restored. Internal
    // step advances use history.replaceState, so they do not
    // re-enter here; only a real navigation (search change) does.
    if (isTutorial) {
      if (tutorialEntryRef.current !== location.search) {
        tutorialEntryRef.current = location.search;
        safeStorage.removeItem('tutorial_arcade_state');
        setShowTutorial(true);
        setLocalBattle(createNewState());
      }
      return;
    }
    tutorialEntryRef.current = null;

    const forceNew = queryParams.get("forceNew") === "true";
    let cancelled = false;

    const initialize = async () => {
      // Returning from login to share a finished arcade game: restore
      // the stashed finished board so Challenge someone can create
      // the link under the signed-in account.
      if (pendingChallenge && isAuthenticated) {
        const pending = loadPendingChallengeBattle();
        if (pending) {
          pending.enabledCards = resolveEnabledCards(pending.enabledCards, pending.specialMoves);
          pending.specialMoves = normalizeSpecialMoves(pending.specialMoves);
        pending.cardHandSize = normalizeCardHandSize(pending.cardHandSize);
                    setLocalBattle(pending);
          return;
        }
      }
      const saved = safeStorage.getItem(storageKey);
      if (saved && !forceNew) {
        try {
          const parsed = JSON.parse(saved);
          parsed.enabledCards = resolveEnabledCards(parsed.enabledCards, parsed.specialMoves);
          parsed.specialMoves = normalizeSpecialMoves(parsed.specialMoves);
          parsed.cardHandSize = normalizeCardHandSize(parsed.cardHandSize);
                    if (parsed.cardHandSize > 0 && parsed.playerRobot) {
            parsed.playerRobot.cardHand = refillHand(parsed.playerRobot.cardHand, parsed.cardHandSize, Math.random, parsed.enabledCards);
            parsed.enemies = (parsed.enemies || []).map((e: any) => ({ ...e, cardHand: refillHand(e.cardHand, parsed.cardHandSize, Math.random, parsed.enabledCards) }));
          }
          parsed.enemies = (parsed.enemies || []).map((e: any) => ({ ...e, isBot: true }));
          setLocalBattle(parsed);
          return;
        } catch {
          safeStorage.removeItem(storageKey);
        }
      }

      if (isChallenge && challengeBattle) {
        const fresh = JSON.parse(JSON.stringify(challengeBattle.battle)) as BattleState;
        fresh.enabledCards = resolveEnabledCards(fresh.enabledCards, fresh.specialMoves);
        fresh.specialMoves = normalizeSpecialMoves(fresh.specialMoves);
        fresh.cardHandSize = normalizeCardHandSize(fresh.cardHandSize);
                if (fresh.cardHandSize > 0) {
          fresh.playerRobot.cardHand = refillHand(fresh.playerRobot.cardHand, fresh.cardHandSize, Math.random, fresh.enabledCards);
          fresh.enemies = fresh.enemies.map((e) => ({ ...e, cardHand: refillHand(e.cardHand, fresh.cardHandSize, Math.random, fresh.enabledCards) }));
        }
        if (!cancelled) {
          setLocalBattle(fresh);
          safeStorage.setItem(storageKey, JSON.stringify(fresh));
        }
        return;
      }

      if (!portalMode && !forceNew && isAuthenticated && token) {
        try {
          const response = await fetch(`${API_BASE_URL}/get-game-state/arcade`, {
            headers: { Authorization: "Bearer " + token },
          });
          if (response.ok) {
            const data = await response.json();
            if (data.gameState) {
              data.gameState.enabledCards = resolveEnabledCards(data.gameState.enabledCards, data.gameState.specialMoves);
              data.gameState.specialMoves = normalizeSpecialMoves(data.gameState.specialMoves);
              data.gameState.cardHandSize = normalizeCardHandSize(data.gameState.cardHandSize);
                            if (!cancelled) {
                setLocalBattle(data.gameState);
                safeStorage.setItem(storageKey, JSON.stringify(data.gameState));
              }
              return;
            }
            throw new Error("Unable to load your saved Arcade campaign.");
          } else if (response.status !== 404) {
            throw new Error("Unable to load your saved Arcade campaign.");
          }
        } catch (loadError: any) {
          if (!cancelled) setError(loadError.message || "Unable to load your saved Arcade campaign.");
          return;
        }
      }

      if (!cancelled) {
        initNewGame();
      }
    };

    initialize();
    return () => {
      cancelled = true;
    };
  }, [storageKey, !!scenario, isAuthenticated, token, location.search, authLoading]);

  // arcade_completed: win detection is render-derived in
  // BattleArena (shared with multiplayer), so fire it here, in the
  // arcade-only wrapper, from a deduped effect. The board
  // fingerprint dedupes playback snapshots and re-renders in
  // memory, and (once actually sent) across reloads of a restored
  // finished game via safeStorage. Tutorial and scenario games
  // never count. If consent is granted after completion, the
  // consent-change tick re-runs the effect so the finish still
  // reports; the persisted dedupe is only written when track()
  // could really send, so a pre-consent finish is not burned.
  const arcadeCompletedKeyRef = React.useRef<string | null>(null);
  const [consentTick, setConsentTick] = useState(0);
  useEffect(() => {
    const onConsent = () => {
      arcadeCompletedKeyRef.current = null;
      setConsentTick((t) => t + 1);
    };
    window.addEventListener(CONSENT_CHANGE_EVENT, onConsent);
    return () => window.removeEventListener(CONSENT_CHANGE_EVENT, onConsent);
  }, []);
  useEffect(() => {
    if (isTutorial || scenario || !localBattle) return;
    const completion = arcadeCompletion(localBattle);
    if (!completion) return;
    if (arcadeCompletedKeyRef.current === completion.dedupeKey) return;
    const dedupeStorageKey = `${storageKey}_completed_reported`;
    try {
      if (safeStorage.getItem(dedupeStorageKey) === completion.dedupeKey) {
        arcadeCompletedKeyRef.current = completion.dedupeKey;
        return;
      }
    } catch {}
    track("arcade_completed", {
      won: completion.won,
      turns: completion.turns,
      bot_count: completion.bot_count,
      player_coins: completion.player_coins,
      authenticated: isAuthenticated,
    });
    if (isChallenge && challengeBattle) {
      track("challenge_match_finished", {
        kind: "arcade",
        source: challengeBattle.source,
        outcome: completion.player_coins > challengeBattle.targetScore
          ? "beat_target"
          : completion.player_coins === challengeBattle.targetScore
            ? "matched_target"
            : "missed_target",
        player_coins: completion.player_coins,
        target_score: challengeBattle.targetScore,
        turns: completion.turns,
        won: completion.won,
      });
    }
    arcadeCompletedKeyRef.current = completion.dedupeKey;
    if (analyticsConfigured() && getAnalyticsConsent() === "granted") {
      try {
        safeStorage.setItem(dedupeStorageKey, completion.dedupeKey);
      } catch {}
    }
  }, [localBattle, isTutorial, !!scenario, storageKey, isAuthenticated, consentTick]);

  const handleQuit = () => { track("arcade_exited", { mode: isTutorial ? "tutorial" : "arcade", turn: localBattle?.turnCount || 0, player_coins: localBattle?.playerRobot?.coins || 0, authenticated: isAuthenticated }); if (portalMode) { initNewGame(); return; } navigate("/"); };

  const handleTerminate = () => {
    track("arcade_exited", { mode: isTutorial ? "tutorial" : "arcade", terminated: true, turn: localBattle?.turnCount || 0, authenticated: isAuthenticated });
    safeStorage.removeItem(storageKey);
    safeStorage.removeItem(`${storageKey}_pending_playback`);
    if (portalMode) { initNewGame(); return; }
    navigate("/");
  };

  // --- 3. Render Priority ---
  // If we have a scenario, render it IMMEDIATELY and skip all other logic
  if (scenario) {
    const base = createNewState();
    const injected: BattleState = {
      ...base,
      ...scenario,
      playerRobot: { ...base.playerRobot, ...(scenario.playerRobot || {}) },
      enemies: scenario.enemies || []
    };

    return (
      <div className="h-full min-h-0 overflow-hidden text-slate-100 font-rajdhani bg-[#020617]">
        <ErrorBoundary>
          <BattleArena 
            onQuit={handleQuit} 
            onTerminate={handleTerminate}
            battle={localBattle || injected}
            setBattle={(val) => {
              const next = typeof val === "function" ? val(localBattle || injected) : val;
              if (next) setLocalBattle(next);
            }}
            isMultiplayer={false}
            portalMode={portalMode}
            onReset={() => {}}
          />
        </ErrorBoundary>
      </div>
    );
  }

  if (error) {
    return (
      <div className="h-full min-h-0 overflow-y-auto flex items-center justify-center bg-[#020617] text-white p-4">
        <div className="bg-red-900/20 border border-red-500 text-red-200 p-4 rounded-md text-center">
          <p>Error: {error}</p>
          <button onClick={() => portalMode ? initNewGame() : navigate("/")} className="mt-4 bg-slate-800 px-4 py-2 rounded">{portalMode ? "Play again" : "Return to Menu"}</button>
        </div>
      </div>
    );
  }

  if (!localBattle) return null;

  return (
    <div className="h-full min-h-0 w-full max-w-full overflow-hidden text-slate-100 selection:bg-cyan-500 selection:text-white font-rajdhani bg-[#020617]">
      <BattleArena
        key={isTutorial ? `tutorial:${location.search}` : "arcade"}
        onQuit={handleQuit}
        onTerminate={handleTerminate}
        battle={localBattle}
        setBattle={(val) => {
          const next = typeof val === "function" ? val(localBattle) : val;
          if (next) {
            setLocalBattle(next);
            if (!isTutorial) safeStorage.setItem(storageKey, JSON.stringify(next));
          }
        }}
        isMultiplayer={false}
            portalMode={portalMode}
        playbackStorageKey={!isTutorial && !portalMode ? `${storageKey}_pending_playback` : undefined}
        onReset={initNewGame}
        tutorialStep={showTutorial ? tutorialStep : null}
        onTutorialClose={() => {
          setShowTutorial(false);
          // Drop ?tutorial=N so consent suppression and tutorial
          // restore do not linger after skipping/finishing.
          const params = new URLSearchParams(location.search);
          params.delete("tutorial");
          params.delete("forceNew");
          const query = params.toString();
          navigate(query ? `/arcade?${query}` : "/arcade", { replace: true });
        }}
        challengeTarget={isChallenge && challengeBattle
          ? { score: challengeBattle.targetScore, challengerName: challengeBattle.challengerName }
          : null}
        challengeReshared={isChallenge}
      />
    </div>
  );
};

export default GameArena;
