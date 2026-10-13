// src/components/GameArena.tsx
import React, { useEffect, useState } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { API_BASE_URL } from '../game/utils';
import BattleArena from './BattleArena';
import {
  generateBoardElements,
  getBotStartPositions,
  getFacingTowardCenter,
  getArenaStartPositions,
} from '../game/boardGenerator';
import { TEST_SCENARIOS } from '../game/testScenarios';
import { GRID_SIZE, BOT_CONFIGS, COINS_TO_WIN } from '../game/utils';
import { Team, Direction, BattleState } from '../types';
import { pushToDataLayer } from '../utils/gtm';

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
  const { token, isAuthenticated } = useAuth();
  const [error, setError] = useState<string | null>(null);
  const [localBattle, setLocalBattle] = useState<BattleState | null>(null);

  // --- 1. Scenario Injection (Immediate Priority) ---
  const queryParams = new URLSearchParams(location.search);
  const scenarioName = queryParams.get("scenario");
  const scenario = scenarioName ? TEST_SCENARIOS[scenarioName] : null;

  const createNewState = (botCount: number = 3): BattleState => {
    const isTest = queryParams.get("test") === "true";
    const currentGridSize = parseInt(queryParams.get("gridSize") || String(GRID_SIZE));
    const enabledHazardsParam = queryParams.get("enabledHazards");
    const enabledHazards = enabledHazardsParam === null
        ? undefined
        : enabledHazardsParam.split(",").filter(Boolean);
    const { walls, coins, hazards } = generateBoardElements(isTest, currentGridSize, enabledHazards);
    const botStarts = getBotStartPositions(currentGridSize);
    const playerStart = getArenaStartPositions(currentGridSize)[0];
    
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
    }));

    return {
        gridSize: currentGridSize,
        coinsToWin: parseInt(queryParams.get("coinsToWin") || String(COINS_TO_WIN)),
        turnSequencing: queryParams.get("turnSequencing") === "INTERLEAVED" ? "INTERLEAVED" : "SEQUENTIAL",
        turn: Team.PLAYER,
        phase: "PROGRAMMING",
        isThinking: false,
        walls,
        coins,
        hazards,
        turnCount: 1,
        playerRobot: {
            id: "guest-player",
            team: Team.PLAYER,
            name: "GUEST_OP",
            position: playerStart,
            facing: getFacingTowardCenter(playerStart, currentGridSize),
            coins: 0,
            currentHp: 100,
            maxHp: 100,
            color: "cyan",
            skipCommandFlag: false,
        },
        enemies,
    };
  };

  // --- 2. Auth/Init Effect ---
  useEffect(() => {
    if (scenario) return;

    if (isAuthenticated) {
            const initializeArcade = async () => {
                try {
                    const isTest = queryParams.get("test") === "true";
                    const botCount = queryParams.get("botCount") || "3";
                    const coinsToWinParam = queryParams.get("coinsToWin");
                    const gridSizeParam = queryParams.get("gridSize");
                    const enabledHazardsParam = queryParams.get("enabledHazards");
                    const turnSequencing = queryParams.get("turnSequencing");
                    const forceNew = queryParams.get("forceNew") === "true";
                    
                    let url = `${API_BASE_URL}/get-singleplayer-game?botCount=${botCount}`;
                    if (forceNew) url += '&forceNew=true';
                    if (isTest) url += '&test=true';
                    if (coinsToWinParam) url += `&coinsToWin=${coinsToWinParam}`;
                    if (gridSizeParam) url += `&gridSize=${gridSizeParam}`;
                    if (enabledHazardsParam !== null) url += `&enabledHazards=${encodeURIComponent(enabledHazardsParam)}`;
                    if (turnSequencing) url += `&turnSequencing=${turnSequencing}`;

                    const response = await fetch(url, {
                        headers: { 'Authorization': `Bearer ${token}` }
                    });
                    if (!response.ok) throw new Error("Failed to initialize arcade session");
                    const data = await response.json();
                    pushToDataLayer({
                      event: 'game_started',
                      game_mode: 'arcade',
                      gameId: data.gameId
                    });
                    navigate(`/game/${data.gameId}${isTest ? '?test=true' : ''}`);
                } catch (err: any) {
                    setError(err.message);
                }
            };        initializeArcade();
    } else {
        const saved = localStorage.getItem('guest_arcade_state');
        const forceNew = queryParams.get("forceNew") === "true";
        if (saved && !forceNew) {
            try {
                setLocalBattle(JSON.parse(saved));
            } catch (e) {
                initNewGuestGame();
            }
        } else {
            initNewGuestGame();
        }
    }
  }, [isAuthenticated, token, navigate, !!scenario]);

  const initNewGuestGame = () => {
    const botCount = parseInt(queryParams.get("botCount") || "3");
    const newState = createNewState(botCount);
    setLocalBattle(newState);
    localStorage.setItem('guest_arcade_state', JSON.stringify(newState));
    pushToDataLayer({
      event: 'game_started',
      game_mode: 'arcade',
      gameId: 'guest-session'
    });
  };

  const handleQuit = () => navigate('/');

  const handleTerminate = async () => {
    if (isAuthenticated) {
        try {
            await fetch(`${API_BASE_URL}/delete-singleplayer-game`, {
                method: 'POST',
                headers: { 'Authorization': `Bearer ${token}` }
            });
        } catch (err) {
            console.error("Failed to delete singleplayer game:", err);
        }
    } else {
        localStorage.removeItem('guest_arcade_state');
    }
    navigate('/');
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
        <div className="min-h-screen text-slate-100 font-rajdhani bg-[#020617]">
          <ErrorBoundary>
          <BattleArena 
            onQuit={handleQuit} 
            onTerminate={handleTerminate}
            battle={localBattle || injected}
            setBattle={(val) => {
                const next = typeof val === 'function' ? val(localBattle || injected) : val;
                if (next) setLocalBattle(next);
            }}
            isMultiplayer={false}
            onReset={() => {}}
          />
          </ErrorBoundary>
        </div>
      );
  }

  if (isAuthenticated) {
    return (
        <div className="min-h-screen flex items-center justify-center bg-[#020617] text-cyan-400 font-rajdhani">
          <div className="text-center animate-pulse">
              <h2 className="text-2xl font-orbitron font-black tracking-widest uppercase">Initializing Persistent Session</h2>
              <p className="text-slate-500 text-xs mt-2 uppercase tracking-[0.2em]">Linking Tactical Data...</p>
          </div>
        </div>
      );
  }

  if (error) {
      return (
          <div className="min-h-screen flex items-center justify-center bg-[#020617] text-white p-4">
              <div className="bg-red-900/20 border border-red-500 text-red-200 p-4 rounded-md text-center">
                  <p>Error: {error}</p>
                  <button onClick={() => navigate('/')} className="mt-4 bg-slate-800 px-4 py-2 rounded">Return to Menu</button>
              </div>
          </div>
      );
  }

  if (!localBattle) return null;

  return (
    <div className="min-h-screen text-slate-100 selection:bg-cyan-500 selection:text-white font-rajdhani bg-[#020617]">
      <BattleArena 
        onQuit={handleQuit} 
        onTerminate={handleTerminate}
        battle={localBattle}
        setBattle={(val) => {
            const next = typeof val === 'function' ? val(localBattle) : val;
            if (next) {
                setLocalBattle(next);
                localStorage.setItem('guest_arcade_state', JSON.stringify(next));
            }
        }}
        isMultiplayer={false}
        onReset={initNewGuestGame}
      />
    </div>
  );
};

export default GameArena;