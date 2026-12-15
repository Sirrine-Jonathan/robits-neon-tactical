// src/components/GameRoom.tsx
import React, { useState, useEffect, useRef } from 'react';
import GamePlayback from './GamePlayback';
import { useParams, useNavigate } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import BattleArena from './BattleArena';
import PlayerSearch, { UserSearchResult } from './PlayerSearch';
import { BattleState } from '../types';
import { API_BASE_URL, MAX_PLAYERS, getColorHex } from '../../constants';
import { toast } from 'sonner';
import { pushToDataLayer } from '../utils/gtm';
import Modal from './common/Modal';
import NotificationDropdown from './NotificationDropdown';
import ProfileLink from './ProfileLink';
import CopyShareLinkButton from './CopyShareLinkButton';
import { usePolling, POLL_INTERVALS } from '../hooks/usePolling';

const GameRoom: React.FC = () => {
  const { gameId } = useParams<{ gameId: string }>();
  const navigate = useNavigate();
  const { token, isAuthenticated, logout, user } = useAuth();
  const [gameState, setGameState] = useState<BattleState | null>(null);
  const [gameName, setGameName] = useState<string | null>(null);
  const [gameStatus, setGameStatus] = useState<string>('waiting');
  const [executionLog, setExecutionLog] = useState<any[] | null>(null);
  const [history, setHistory] = useState<any[]>([]);
  const [hasLockedMoves, setHasLockedMoves] = useState(false);
  const [lockedMoves, setLockedMoves] = useState<any[] | null>(null);
  const [playerLockStatus, setPlayerLockStatus] = useState<any[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [outstandingInvites, setOutstandingInvites] = useState<string[]>([]);
  const [publicGameInfo, setPublicGameInfo] = useState<any | null>(null);
  const [maxPlayers, setMaxPlayers] = useState<number>(MAX_PLAYERS);
  const [rematch, setRematch] = useState<any>(null);
  const [publicId, setPublicId] = useState<string | null>(null);
  const [quickInvite, setQuickInvite] = useState<any[]>([]);
  const [showTerminateModal, setShowTerminateModal] = useState(false);
  const [numericGameId, setNumericGameId] = useState<number | null>(null);
  const [rematchBusy, setRematchBusy] = useState(false);
  const fetchSeqRef = useRef(0);

  // Previous poll's opponent names / status, to toast arrivals and
  // the waiting -> active transition exactly once.
  const prevOpponentNamesRef = useRef<Set<string> | null>(null);
  const prevStatusRef = useRef<string | null>(null);
  const hasLoadedRef = useRef(false);

  const fetchGameState = async () => {
    if (!gameId || !token) return;
    const seq = ++fetchSeqRef.current;
    const isStale = () => seq !== fetchSeqRef.current;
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

      if (response.status === 403) {
          // Not a player (yet)? Fetch public info so the join screen
          // stays live: new players and a game starting show up here
          // without a refresh, and joining flips us to the match room.
          const infoRes = await fetch(`${API_BASE_URL}/get-game-info/${gameId}`, {
              headers: { 'Authorization': `Bearer ${token}` }
          });
          if (infoRes.ok) {
              const info = await infoRes.json();
              if (prevStatusRef.current === 'waiting' && info.status === 'active') {
                  toast.info("That match has started.");
              }
              prevStatusRef.current = info.status;
              setPublicGameInfo(info);
              setGameStatus(info.status);
              hasLoadedRef.current = true;
              setIsLoading(false);
              return;
          }
      }

      if (!response.ok) {
        const errorData = await response.json().catch(() => ({}));
        throw new Error(errorData.message || `Failed to fetch game state: ${response.status}`);
      }

      const data = await response.json();
      if (isStale()) return; // a newer poll already landed

      if (data.spectator) {
        // Share-link limited view for non-players.
        setPublicGameInfo({
          name: data.gameName, status: data.gameStatus,
          players: data.players || [], history: data.history || [],
          gridSize: data.gridSize, numericGameId: data.gameId,
          currentTurn: data.currentTurn,
        });
        setPublicId(data.publicId || null);
        setGameStatus(data.gameStatus);
        hasLoadedRef.current = true;
        setIsLoading(false);
        return;
      }
      if (data.publicId) setPublicId(data.publicId);
      if (typeof data.gameId === 'number') setNumericGameId(data.gameId);

      // Toast new arrivals and the game starting (host included: the
      // start handler also toasts, but this covers every other player).
      const opponentNames: string[] = (data.gameState?.enemies || [])
        .map((e: any) => e?.name)
        .filter(Boolean);
      if (prevOpponentNamesRef.current) {
        for (const name of opponentNames) {
          if (!prevOpponentNamesRef.current.has(name)) {
            toast.info(`${name} joined the match.`);
          }
        }
      }
      prevOpponentNamesRef.current = new Set(opponentNames);
      if (prevStatusRef.current === 'waiting' && data.gameStatus === 'active') {
        toast.success("Battle started!");
      }
      // A poll that started before the host pressed start can land
      // after it; never bounce an active game back to the waiting room.
      if (!(prevStatusRef.current === 'active' && data.gameStatus === 'waiting')) {
        prevStatusRef.current = data.gameStatus;
      }

      setPublicGameInfo(null); // Clear public info on successful private fetch
      setGameState(data.gameState);
      setGameName(data.gameName || null);
      setGameStatus(prev => (prev === 'active' && data.gameStatus === 'waiting' ? prev : data.gameStatus));
      setExecutionLog(data.executionLog);
      setHistory(data.history || []);
      setHasLockedMoves(data.hasLockedMoves || false);
      setLockedMoves(data.lockedMoves || null);
      setPlayerLockStatus(data.playerLockStatus || []);
      setOutstandingInvites(data.outstandingInvites || []);
      if (data.maxPlayers) setMaxPlayers(data.maxPlayers);
      setRematch(data.rematch || null);
      hasLoadedRef.current = true;
    } catch (err: any) {
      console.error("Error fetching game state:", err);
      // A failed background poll shouldn't replace a working screen
      // with an error page; only surface errors on the initial load.
      if (!hasLoadedRef.current) {
        setError(err.message || "An unknown error occurred while fetching game state.");
      }
    } finally {
      setIsLoading(false);
    }
  };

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
    prevOpponentNamesRef.current = null;
    prevStatusRef.current = null;
    hasLoadedRef.current = false;
    fetchGameState();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gameId, isAuthenticated, navigate, token]);

  // Live updates without refreshing: player joins, invites being
  // accepted, and the host starting the game all land via this poll.
  // Faster while waiting in the match room, slower during a battle,
  // off once the game is over. Pauses in background tabs and
  // refetches on focus (see usePolling).
  const pollInterval =
    gameStatus === 'waiting'
      ? POLL_INTERVALS.matchRoom
      : gameStatus === 'active'
        ? POLL_INTERVALS.activeGame
        : 0;
  usePolling(fetchGameState, pollInterval, pollInterval > 0 && isAuthenticated);

  const handleLeaveGame = async () => {
    try {
        const response = await fetch(`${API_BASE_URL}/leave-game`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${token}`
            },
            body: JSON.stringify({ gameId: publicGameInfo?.numericGameId || parseInt(gameId!) })
        });
        if (response.ok) {
            toast.success("You have left the game.");
            navigate('/lobby');
        } else {
            const err = await response.json();
            toast.error(err.message);
        }
    } catch (e) {
        toast.error("Failed to leave the game.");
    }
  };

  const handleBackToLobby = () => {
    // In multiplayer, quitting might involve marking player as disconnected
    // For now, simply navigate back to lobby
    navigate('/lobby');
  };

  useEffect(() => {
    if (!token) return;
    fetch(`${API_BASE_URL}/friends`, { headers: { Authorization: `Bearer ${token}` } })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!d) return;
        const seen = new Set<string>();
        const list = [...(d.friends || []).map((f: any) => ({ ...f, kind: "Friend" })),
                      ...(d.recentOpponents || []).map((f: any) => ({ ...f, kind: "Recent opponent" }))]
          .filter((f: any) => !seen.has(f.userId) && seen.add(f.userId));
        setQuickInvite(list);
      })
      .catch(() => {});
  }, [token]);

  const handleRematchOptIn = async () => {
    try {
      const res = await fetch(`${API_BASE_URL}/rematch-opt-in`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ gameId: publicGameInfo?.numericGameId || parseInt(gameId!) }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || "Opt-in failed");
      setRematch((prev: any) => prev ? { ...prev, optIns: data.optIns } : prev);
      if (data.started) {
        toast.success("Everyone is in. Battle started!");
        prevStatusRef.current = 'active';
        setGameStatus('active');
        fetchGameState();
      } else {
        toast.success("You are in for the rematch. Waiting for the other operators.");
      }
    } catch (e: any) { toast.error(e.message); }
  };

  const handleCreateRematch = async () => {
    if (rematchBusy) return;
    setRematchBusy(true);
    try {
      const res = await fetch(`${API_BASE_URL}/create-rematch`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        // Route id may be an unguessable publicId; never parseInt it.
        body: JSON.stringify({ gameId: numericGameId ?? gameId }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.message || "Rematch failed");
      toast.success(data.existing ? "Rematch lobby is already open. You are in." : "Rematch lobby created. You are in; waiting for the other operators to opt in.");
      navigate(`/game/${data.publicId || data.gameId}`);
    } catch (e: any) {
      toast.error(e.message || "Rematch failed");
      setRematchBusy(false);
    }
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
      toast.success("Battle started!");
      prevStatusRef.current = 'active';
      setGameStatus('active');
      fetchGameState();
      pushToDataLayer({
        event: 'game_started',
        game_mode: 'multiplayer',
        gameId
      });
    } catch (err: any) {
      setError(err.message);
    } finally {
      setIsLoading(false);
    }
  };

  const handleTerminateGame = () => {
    setShowTerminateModal(true);
  };

  const confirmTerminate = async () => {
    setShowTerminateModal(false);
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

  const handleInvite = async (user: UserSearchResult) => {
    try {
      const response = await fetch(`${API_BASE_URL}/invite-player`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({ gameId, targetUserId: user.userId })
      });
      if (response.ok) {
          toast.success(`Invite sent to ${user.username}`);
          setOutstandingInvites(prev => prev.includes(user.username) ? prev : [...prev, user.username]);
          fetchGameState();
          pushToDataLayer({
            event: 'multiplayer-invite-sent',
            gameId,
            targetUser: user.username
          });
      } else {
          const err = await response.json();
          toast.error(err.message || "Failed to invite player.");
      }
    } catch (error) {
       console.error("Invite error", error);
       toast.error("An unexpected error occurred.");
    }
  };

  const handleJoinGame = async () => {
    setIsLoading(true);
    try {
      const response = await fetch(`${API_BASE_URL}/join-game`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ gameId: publicGameInfo?.numericGameId || parseInt(gameId!) }),
      });

      if (response.status === 401) {
        logout();
        navigate("/login");
        return;
      }

      if (!response.ok) {
        const errData = await response.json();
        throw new Error(errData.message || "Failed to join game");
      }

      toast.success("Joined match successfully.");
      // Refetch instead of reloading the page: the private game-state
      // response replaces the public join screen with the match room.
      setPublicGameInfo(null);
      setIsLoading(true);
      await fetchGameState();
    } catch (err: any) {
      toast.error(err.message);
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

  if (publicGameInfo) {
      return (
        <div className="min-h-screen flex items-center justify-center bg-[#020617] text-slate-100 font-rajdhani p-8">
          <div className="max-w-md w-full bg-slate-900 border border-slate-800 p-8 rounded-xl shadow-2xl space-y-6 text-center">
            <div className="flex justify-end -mb-4"><NotificationDropdown /></div>
            <h1 className="text-3xl font-orbitron font-black text-cyan-400">MISSION DETAILS</h1>
            <div className="text-xl font-bold uppercase tracking-widest text-fuchsia-400">{publicGameInfo.name}</div>
            
            <div className="space-y-2 text-left bg-slate-950 p-4 rounded border border-slate-800/50">
                <div className="text-xs text-slate-500 uppercase font-bold">Status: <span className="text-slate-300">{publicGameInfo.status}</span></div>
                <div className="text-xs text-slate-500 uppercase font-bold">Operators:</div>
                <div className="flex flex-wrap gap-2">
                    {publicGameInfo.players.map((p: any, i: number) => (
                        <div key={i} className="flex items-center gap-1 bg-slate-900 px-2 py-1 rounded border border-slate-800">
                            <div className="w-2 h-2 rounded-full" style={{ backgroundColor: getColorHex(p.color) }}></div>
                            <span className="text-xs font-bold text-slate-300">{p.username}</span>
                        </div>
                    ))}
                </div>
            </div>

            {publicGameInfo.status === 'waiting' ? (
                <button 
                    onClick={handleJoinGame}
                    className="w-full bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-orbitron font-black py-3 rounded transition-all neon-glow-cyan"
                >
                    JOIN MATCH
                </button>
            ) : (
                <div className="space-y-4 text-left">
                    <p className="text-center text-slate-400 text-sm font-bold uppercase tracking-widest">
                        {publicGameInfo.status === 'completed' ? "Match completed" : `Match in progress — turn ${publicGameInfo.currentTurn || ""}`}
                    </p>
                    <ol className="space-y-1" aria-label="Standings">
                        {(publicGameInfo.players || []).map((p: any, i: number) => (
                            <li key={i} className="flex justify-between text-sm bg-slate-950 px-3 py-2 rounded border border-slate-800">
                                <span className="font-bold text-slate-200">{i + 1}. {p.username}</span>
                                <span className="text-cyan-300 font-bold">{p.coins ?? 0} coins</span>
                            </li>
                        ))}
                    </ol>
                    {publicGameInfo.status === 'completed' && (
                        <GamePlayback history={publicGameInfo.history || []} gridSize={publicGameInfo.gridSize || 12} />
                    )}
                </div>
            )}
            
            <button onClick={() => navigate('/lobby')} className="w-full text-slate-500 hover:text-slate-300 transition-colors uppercase text-sm font-bold tracking-widest mt-4">
                Back to Lobby
            </button>
          </div>
        </div>
      );
  }

  if (gameStatus === 'waiting') {
    const isHost = gameState?.playerRobot.role === 'PLAYER_1';
    const allPlayers = [gameState?.playerRobot, ...(gameState?.enemies || [])];

    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-[#020617] text-slate-100 font-rajdhani p-8">
        <div className="max-w-md w-full bg-slate-900 border border-slate-800 p-8 rounded-xl shadow-2xl space-y-8">
          <div className="flex justify-end -mb-4"><NotificationDropdown /></div>
          <div className="text-center">
            <h1 className="text-3xl font-orbitron font-black text-cyan-400 mb-2">MATCH ROOM</h1>
            {gameName && <div className="text-fuchsia-400 font-bold uppercase tracking-widest text-lg mb-2">{gameName}</div>}
            <p className="text-slate-400 tracking-widest uppercase text-sm">{rematch ? "Rematch lobby — opt in to play" : "Waiting for Combatants..."}</p>
            <p className="text-slate-500 text-sm mt-2">{rematch ? "The board opens once the rematch starts. It starts automatically when every operator has opted in, or the host can start it once at least 2 are in." : "The board opens once the host initializes the battle."}</p>
            <div className="mt-2"><CopyShareLinkButton shareId={publicId || String(gameId)} className="text-[10px]" /></div>
          </div>

          <div className="space-y-4">
            <h2 className="text-slate-500 uppercase text-xs font-bold tracking-tighter border-b border-slate-800 pb-1">Joined Operators</h2>
            {allPlayers.map((p, i) => p && (
              <div key={i} className="flex items-center gap-3 bg-slate-950 p-3 rounded border border-slate-800/50">
                <div className="w-2 h-2 rounded-full" style={{ backgroundColor: getColorHex(p.color) }}></div>
                <ProfileLink username={p.name} className="font-bold" />
                {rematch && (
                  <span className={`ml-auto text-[10px] px-2 py-0.5 rounded border font-black ${rematch.optIns?.includes((p as any).userId) ? "bg-emerald-900/30 text-emerald-400 border-emerald-500/30" : "bg-slate-800 text-slate-400 border-slate-600"}`}>
                    {rematch.optIns?.includes((p as any).userId) ? "OPTED IN" : "NOT IN YET"}
                  </span>
                )}
                {p.role === 'PLAYER_1' && <span className={`${rematch ? "" : "ml-auto"} text-[10px] bg-cyan-900/30 text-cyan-400 px-2 py-0.5 rounded border border-cyan-500/30 font-black`}>HOST</span>}
              </div>
            ))}
            {outstandingInvites.map((username, i) => (
               <div key={`invite-${i}`} className="flex items-center gap-3 bg-slate-950/20 p-3 rounded border border-dashed border-slate-700/30 opacity-70">
                  <div className="w-2 h-2 rounded-full bg-slate-700 animate-pulse"></div>
                  <span className="font-bold text-slate-400 italic">Invited: {username}</span>
               </div>
            ))}
            {Array.from({ length: Math.max(0, maxPlayers - allPlayers.length - outstandingInvites.length) }).map((_, i) => (
              <div key={i} className="flex items-center gap-3 bg-slate-950/30 p-3 rounded border border-dashed border-slate-800/50 text-slate-400 italic text-sm">
                <span>Waiting for signal...</span>
              </div>
            ))}
          </div>

          {rematch && !rematch.optIns?.includes(gameState?.playerRobot?.userId || user?.userId) && (
            <button onClick={handleRematchOptIn} className="w-full bg-fuchsia-600 hover:bg-fuchsia-500 text-white font-orbitron font-black py-3 rounded uppercase tracking-widest text-sm">
              Opt in to rematch
            </button>
          )}
          {quickInvite.length > 0 && (
            <div className="border-t border-slate-800 pt-4">
              <h2 className="text-slate-500 uppercase text-xs font-bold tracking-tighter mb-2">Friends & Recent Opponents</h2>
              <ul className="space-y-2">
                {quickInvite.filter((f) => !allPlayers.some((p) => p && p.name === f.username)).map((f) => (
                  <li key={f.userId} className="flex items-center gap-2 bg-slate-950 p-2 rounded border border-slate-800/50">
                    <span className="font-bold text-sm">{f.username}</span>
                    <span className="text-[10px] text-slate-500 uppercase">{f.kind}</span>
                    <button onClick={() => handleInvite(f)} disabled={outstandingInvites.includes(f.username)}
                      className="ml-auto text-[10px] bg-cyan-900/50 hover:bg-cyan-800 disabled:opacity-50 text-cyan-400 px-2 py-1 rounded border border-cyan-500/30 font-bold uppercase tracking-wider">
                      {outstandingInvites.includes(f.username) ? "SENT" : "INVITE"}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
          <div className="border-t border-slate-800 pt-4">
             <h2 className="text-slate-500 uppercase text-xs font-bold tracking-tighter mb-2">Invite Reinforcements</h2>
             <PlayerSearch 
                placeholder="Search operator callsign..."
                renderActions={(user) => {
                    const isAlreadyInvited = outstandingInvites.includes(user.username);
                    const isAlreadyJoined = allPlayers.some(p => p.name === user.username);
                    if (isAlreadyJoined) return <span className="text-[10px] text-emerald-500 font-bold">JOINED</span>;
                    if (isAlreadyInvited) return <span className="text-[10px] text-slate-500 font-bold">SENT</span>;
                    return (
                    <button
                        onClick={() => handleInvite(user)}
                        className="text-[10px] bg-cyan-900/50 hover:bg-cyan-800 text-cyan-400 px-2 py-1 rounded border border-cyan-500/30 font-bold uppercase tracking-wider transition-colors whitespace-nowrap"
                    >
                        INVITE
                    </button>
                    );
                }}
             />
          </div>

          <div className="flex flex-col gap-3">
            {isHost ? (
              <>
                <button
                  onClick={handleStartGame}
                  disabled={rematch ? (rematch.optIns?.length || 0) < 2 : allPlayers.length < 2}
                  className="w-full bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-orbitron font-black py-4 rounded transition-all neon-glow-cyan disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  INITIALIZE BATTLE
                </button>
                <button
                  onClick={handleBackToLobby}
                  className="w-full text-slate-500 hover:text-slate-300 transition-colors uppercase text-sm font-bold tracking-widest py-2"
                >
                  Return to Lobby
                </button>
                <div className="border-t border-slate-800/50 pt-2 mt-2">
                    <button
                    onClick={handleTerminateGame}
                    className="w-full text-red-900 hover:text-red-500 font-bold py-2 rounded transition-all uppercase tracking-widest text-[10px]"
                    >
                    CANCEL GAME
                    </button>
                </div>
              </>
            ) : (
              <div className="text-center p-4 bg-slate-800/50 rounded border border-slate-700 italic text-slate-400 animate-pulse text-sm">
                {rematch ? "Waiting for every operator to opt in — the rematch starts automatically." : "Waiting for host to initialize..."}
              </div>
            )}
          </div>
          
          {!isHost && (
            <div className="flex flex-col gap-3 border-t border-slate-800 pt-6">
                <button onClick={handleLeaveGame} className="w-full bg-red-900/50 hover:bg-red-800/50 text-red-400 font-bold py-3 rounded border border-red-500/30 transition-all uppercase tracking-widest text-xs">
                    Leave Game
                </button>
                <button onClick={handleBackToLobby} className="w-full text-slate-500 hover:text-slate-300 transition-colors uppercase text-sm font-bold tracking-widest">
                    Back to Lobby
                </button>
            </div>
          )}
        </div>
        <Modal
          isOpen={showTerminateModal}
          onClose={() => setShowTerminateModal(false)}
          title={<span className="text-red-500 font-black uppercase">Terminate Session?</span>}
        >
          <div className="p-6 text-center space-y-4">
            <p className="text-slate-300 text-sm">
              Are you sure you want to terminate this match? This will cancel the game for everyone and cannot be undone.
            </p>
            <div className="flex gap-2 justify-center">
              <button
                onClick={() => setShowTerminateModal(false)}
                className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-white rounded font-bold uppercase text-xs"
              >
                Abort
              </button>
              <button
                onClick={confirmTerminate}
                className="px-4 py-2 bg-red-600 hover:bg-red-500 text-white rounded font-bold uppercase text-xs"
              >
                Confirm Termination
              </button>
            </div>
          </div>
        </Modal>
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

  if (gameStatus === 'completed' && gameState) {
    const standings = [gameState.playerRobot, ...(gameState.enemies || [])]
      .slice().sort((a: any, b: any) => (b.coins || 0) - (a.coins || 0));
    const winner = standings[0];
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#020617] text-slate-100 font-rajdhani p-4">
        <div className="max-w-md w-full bg-slate-900 border border-slate-800 p-8 rounded-xl shadow-2xl space-y-6">
          <div className="flex justify-end -mb-4"><NotificationDropdown /></div>
          <div className="text-center space-y-2">
            <h1 className="text-3xl font-orbitron font-black text-fuchsia-400">MATCH COMPLETED</h1>
            {gameName && <div className="font-bold uppercase tracking-widest text-slate-300">{gameName}</div>}
            {winner && <p role="status" className="text-slate-400">{winner.name} wins</p>}
            <div><CopyShareLinkButton shareId={publicId || String(gameId)} className="text-[10px]" /></div>
          </div>
          <ol className="space-y-1" aria-label="Final standings">
            {standings.map((r: any, i: number) => (
              <li key={r.id || i} className="flex justify-between text-sm bg-slate-950 px-3 py-2 rounded border border-slate-800">
                <span className="font-bold text-slate-200">{i + 1}. <ProfileLink username={r.name} /></span>
                <span className="text-cyan-300 font-bold">{r.coins ?? 0} coins</span>
              </li>
            ))}
          </ol>
          <GamePlayback history={history || []} gridSize={gameState.gridSize || 12} />
          <button onClick={handleCreateRematch} disabled={rematchBusy}
            className="w-full bg-fuchsia-600 hover:bg-fuchsia-500 disabled:opacity-50 text-white font-orbitron font-black py-3 rounded uppercase tracking-widest text-sm">
            {rematchBusy ? "Opening rematch..." : "Rematch"}
          </button>
          <p className="text-slate-500 text-xs text-center">Same settings. Everyone from this match is invited and must opt in; it starts automatically when everyone is in.</p>
          <button onClick={() => navigate('/lobby')} className="w-full text-slate-500 hover:text-slate-300 uppercase text-sm font-bold tracking-widest">
            Back to Lobby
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
        onQuit={handleBackToLobby} 
        onTerminate={handleBackToLobby}
        onReset={handleBackToLobby}
        battle={gameState}
        setBattle={setGameState}
        isMultiplayer={true} 
        gameId={gameId} 
        executionLog={executionLog || undefined}
        gameStatus={gameStatus}
        onStartGame={handleStartGame}
        history={history}
        hasLockedMoves={hasLockedMoves}
        lockedMoves={lockedMoves}
        playerLockStatus={playerLockStatus}
        gameName={gameName}
        shareId={publicId || gameId}
        numericGameId={numericGameId}
    />
  );
};

export default GameRoom;

