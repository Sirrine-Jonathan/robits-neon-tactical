// src/components/GameRoom.tsx
import React, { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import BattleArena from './BattleArena';
import { BattleState } from '../../types';
import { API_BASE_URL } from '../../constants';

const GameRoom: React.FC = () => {
  const { gameId } = useParams<{ gameId: string }>();
  const navigate = useNavigate();
  const { token, isAuthenticated, logout } = useAuth();
  const [gameState, setGameState] = useState<BattleState | null>(null);
  const [gameName, setGameName] = useState<string | null>(null);
  const [gameStatus, setGameStatus] = useState<string>('waiting');
  const [executionLog, setExecutionLog] = useState<any[] | null>(null);
  const [history, setHistory] = useState<any[]>([]);
  const [hasLockedMoves, setHasLockedMoves] = useState(false);
  const [playerLockStatus, setPlayerLockStatus] = useState<any[]>([]);
  const [enteredArenaEarly, setEnteredArenaEarly] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isAuthenticated || !token) {
      navigate('/login');
      return;
    }
    if (!gameId) {
      setError("Game ID is missing from the URL.");
      setIsLoading(false);
      return;
    }

    const fetchGameState = async () => {
      try {
        const response = await fetch(`${API_BASE_URL}/get-game-state/${gameId}`, {
          headers: {
            'Authorization': `Bearer ${token}`
          }
        });

        if (response.status === 401) {
            logout();
            navigate('/login');
            return;
        }

        if (!response.ok) {
          const errorData = await response.json();
          throw new Error(errorData.message || `Failed to fetch game state: ${response.status}`);
        }

        const data = await response.json();
        setGameState(data.gameState);
        setGameName(data.gameName || null);
        setGameStatus(data.gameStatus);
        setExecutionLog(data.executionLog);
        setHistory(data.history || []);
        setHasLockedMoves(data.hasLockedMoves || false);
        setPlayerLockStatus(data.playerLockStatus || []);
      } catch (err: any) {
        console.error("Error fetching game state:", err);
        setError(err.message || "An unknown error occurred while fetching game state.");
      } finally {
        setIsLoading(false);
      }
    };

    fetchGameState();

    // Polling while waiting
    let interval: any;
    if (gameStatus === 'waiting' || gameStatus === 'active') {
        interval = setInterval(fetchGameState, gameStatus === 'active' ? 2000 : 3000);
    }
    
    return () => {
        if (interval) clearInterval(interval);
    };
  }, [gameId, isAuthenticated, navigate, token, gameStatus]);

  const handleQuitGame = () => {
    // In multiplayer, quitting might involve marking player as disconnected
    // For now, simply navigate back to lobby
    navigate('/lobby');
  };

  const handleStartGame = async () => {
    setIsLoading(true);
    try {
      const response = await fetch(`${API_BASE_URL}/start-game`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({ gameId })
      });
      if (!response.ok) {
          const errData = await response.json();
          throw new Error(errData.message || "Failed to start game");
      }
      setGameStatus('active');
    } catch (err: any) {
      setError(err.message);
    } finally {
      setIsLoading(false);
    }
  };

  const handleTerminateGame = async () => {
    if (!window.confirm("Are you sure you want to terminate this match? This will cancel the game for everyone.")) {
        return;
    }
    
    setIsLoading(true);
    try {
      const response = await fetch(`${API_BASE_URL}/terminate-game`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({ gameId })
      });
      if (!response.ok) {
          const errData = await response.json();
          throw new Error(errData.message || "Failed to terminate game");
      }
      navigate('/lobby');
    } catch (err: any) {
      setError(err.message);
      setIsLoading(false);
    }
  };

  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gradient-to-b from-slate-900 to-black text-white">
        Loading game...
      </div>
    );
  }

  if (error) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gradient-to-b from-slate-900 to-black text-white p-4">
        <div className="bg-red-900/20 border border-red-500 text-red-200 p-4 rounded-md">
          Error: {error}
          <button onClick={() => navigate('/lobby')} className="mt-4 block w-full bg-red-700 hover:bg-red-600 px-4 py-2 rounded">
            Back to Lobby
          </button>
        </div>
      </div>
    );
  }

  if (gameStatus === 'waiting' && !enteredArenaEarly) {
    const isHost = gameState?.playerRobot.role === 'PLAYER_1';
    const allPlayers = [gameState?.playerRobot, ...(gameState?.enemies || [])];

    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-[#020617] text-slate-100 font-rajdhani p-8">
        <div className="max-w-md w-full bg-slate-900 border border-slate-800 p-8 rounded-xl shadow-2xl space-y-8">
          <div className="text-center">
            <h1 className="text-3xl font-orbitron font-black text-cyan-400 mb-2">MATCH ROOM</h1>
            {gameName && <div className="text-fuchsia-400 font-bold uppercase tracking-widest text-lg mb-2">{gameName}</div>}
            <p className="text-slate-400 tracking-widest uppercase text-sm">Waiting for Combatants...</p>
          </div>

          <div className="space-y-4">
            <h2 className="text-slate-500 uppercase text-xs font-bold tracking-tighter border-b border-slate-800 pb-1">Joined Operators</h2>
            {allPlayers.map((p, i) => p && (
              <div key={i} className="flex items-center gap-3 bg-slate-950 p-3 rounded border border-slate-800/50">
                <div className="w-2 h-2 rounded-full" style={{ backgroundColor: p.color }}></div>
                <span className="font-bold">{p.name}</span>
                {p.role === 'PLAYER_1' && <span className="ml-auto text-[10px] bg-cyan-900/30 text-cyan-400 px-2 py-0.5 rounded border border-cyan-500/30 font-black">HOST</span>}
              </div>
            ))}
            {Array.from({ length: 4 - allPlayers.length }).map((_, i) => (
              <div key={i} className="flex items-center gap-3 bg-slate-950/30 p-3 rounded border border-dashed border-slate-800/50 text-slate-700 italic text-sm">
                <span>Waiting for signal...</span>
              </div>
            ))}
          </div>

          <div className="flex flex-col gap-3">
            <button
              onClick={() => setEnteredArenaEarly(true)}
              className="w-full bg-slate-800 hover:bg-slate-700 text-cyan-400 font-bold py-3 rounded border border-slate-700 transition-all uppercase tracking-widest text-xs"
            >
              Enter Tactical Interface
            </button>

            {isHost ? (
              <>
                <button
                  onClick={handleStartGame}
                  disabled={allPlayers.length < 2}
                  className="w-full bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-orbitron font-black py-4 rounded transition-all neon-glow-cyan disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  INITIALIZE BATTLE
                </button>
                <button
                  onClick={handleTerminateGame}
                  className="w-full bg-red-950/40 hover:bg-red-900/60 text-red-500 font-bold py-2 rounded border border-red-900/50 transition-all uppercase tracking-widest text-[10px]"
                >
                  TERMINATE MATCH
                </button>
              </>
            ) : (
              <div className="text-center p-4 bg-slate-800/50 rounded border border-slate-700 italic text-slate-400 animate-pulse text-sm">
                Waiting for host to initialize...
              </div>
            )}
          </div>
          
          <button onClick={handleQuitGame} className="w-full text-slate-500 hover:text-slate-300 transition-colors uppercase text-sm font-bold tracking-widest">
            Leave Room
          </button>
        </div>
      </div>
    );
  }

  if (gameStatus === 'cancelled' || gameStatus === 'abandoned') {
    const isAbandoned = gameStatus === 'abandoned';
    return (
        <div className="min-h-screen flex items-center justify-center bg-[#020617] text-slate-100 font-rajdhani p-8">
          <div className="max-w-md w-full bg-slate-900 border border-red-900/50 p-8 rounded-xl shadow-2xl space-y-6 text-center">
            <h1 className="text-3xl font-orbitron font-black text-red-500">
                {isAbandoned ? "MATCH ABANDONED" : "MATCH TERMINATED"}
            </h1>
            <p className="text-slate-400 uppercase tracking-widest text-sm">
                {isAbandoned 
                    ? "The signal was lost due to prolonged inactivity from all operators." 
                    : "The host has cancelled this session or the signal has timed out."}
            </p>
            <button 
              onClick={() => navigate('/lobby')} 
              className="w-full bg-slate-800 hover:bg-slate-700 text-slate-100 font-bold py-3 rounded border border-slate-700 transition-all uppercase tracking-widest text-xs"
            >
              Return to Lobby
            </button>
          </div>
        </div>
      );
  }

  if (!gameState) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gradient-to-b from-slate-900 to-black text-white">
        Game state not available.
      </div>
    );
  }

  return (
    <BattleArena 
        onQuit={handleQuitGame} 
        onTerminate={handleQuitGame}
        battle={gameState}
        setBattle={setGameState}
        isMultiplayer={true} 
        gameId={gameId} 
        executionLog={executionLog || undefined}
        gameStatus={gameStatus}
        onStartGame={handleStartGame}
        history={history}
        hasLockedMoves={hasLockedMoves}
        playerLockStatus={playerLockStatus}
    />
  );
};

export default GameRoom;

