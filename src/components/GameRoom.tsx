// src/components/GameRoom.tsx
import React, { useState, useEffect, useRef } from 'react';
import GamePlayback from './GamePlayback';
import { useParams, useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import BattleArena from './BattleArena';
import PlayerSearch, { UserSearchResult } from './PlayerSearch';
import { BattleState } from '../types';
import { API_BASE_URL, MAX_PLAYERS, getColorHex } from '../../constants';
import { toast } from 'sonner';
import { pushToDataLayer } from '../utils/gtm';
import { track, trackOncePerPageLoad } from '../analytics';
import Modal from './common/Modal';
import ProfileLink from './ProfileLink';
import UserAvatar from './UserAvatar';
import CopyShareLinkButton from './CopyShareLinkButton';
import ChallengeButton from './ChallengeButton';
import NotificationDropdown from './NotificationDropdown';
import { usePolling, POLL_INTERVALS } from '../hooks/usePolling';
import { specialMovesLabel } from '../game/specials';
import { cardHandLabel } from '../game/cards';
import { HAZARD_OPTIONS } from './HazardPicker';
import PlayerTags from './PlayerTags';

const GameRoom: React.FC = () => {
  const { gameId } = useParams<{ gameId: string }>();
  const navigate = useNavigate();
  const location = useLocation();
  const { token, isAuthenticated, logout, user } = useAuth();
  const [gameState, setGameState] = useState<BattleState | null>(null);
  const [gameName, setGameName] = useState<string | null>(null);
  const [gameStatus, setGameStatus] = useState<string>('waiting');
  const [executionLog, setExecutionLog] = useState<any[] | null>(null);
  const [history, setHistory] = useState<any[]>([]);
  const [hasLockedMoves, setHasLockedMoves] = useState(false);
  const [lockedMoves, setLockedMoves] = useState<any[] | null>(null);
  const [lockedCardTrashId, setLockedCardTrashId] = useState<string | null>(null);
  const [playerLockStatus, setPlayerLockStatus] = useState<any[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [outstandingInvites, setOutstandingInvites] = useState<string[]>([]);
  const [pendingInvites, setPendingInvites] = useState<string[]>([]);
  const [publicGameInfo, setPublicGameInfo] = useState<any | null>(null);
  const [maxPlayers, setMaxPlayers] = useState<number>(MAX_PLAYERS);
  const [botHosted, setBotHosted] = useState(false);
  const [humansOnly, setHumansOnly] = useState(false);
  const [rematch, setRematch] = useState<any>(null);
  const [publicId, setPublicId] = useState<string | null>(null);
  const [quickInvite, setQuickInvite] = useState<any[]>([]);
  const [showTerminateModal, setShowTerminateModal] = useState(false);
  const [showGameInfo, setShowGameInfo] = useState(false);
  const [numericGameId, setNumericGameId] = useState<number | null>(null);
  const [rematchBusy, setRematchBusy] = useState(false);
  const [challengeId, setChallengeId] = useState<string | null>(null);
  // A live active -> completed transition keeps the arena mounted
  // until the final moves replay; only then are standings/winner
  // declared. Reloading an already-completed game goes straight
  // to standings with manual playback.
  const [finalReplayPending, setFinalReplayPending] = useState(false);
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
        },
        cache: "no-store",
      });

      if (response.status === 401) {
          logout();
          navigate('/login', { state: { from: location } });
          return;
      }

      if (response.status === 403) {
          // Not a player (yet)? Fetch public info so the join screen
          // stays live: new players and a game starting show up here
          // without a refresh, and joining flips us to the game room.
          const infoRes = await fetch(`${API_BASE_URL}/get-game-info/${gameId}`, {
              headers: { 'Authorization': `Bearer ${token}` },
              cache: "no-store",
          });
          if (infoRes.ok) {
              const info = await infoRes.json();
              if (prevStatusRef.current === 'waiting' && info.status === 'active') {
                  toast.info("That game has started.");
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
          gridSize: data.gridSize, numericGameId: data.gameId, specialMoves: data.specialMoves, cardHandSize: data.cardHandSize, enabledCards: data.enabledCards,
          walls: data.walls || [], hazards: data.hazards || [], coinsToWin: data.coinsToWin,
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
            toast.info(`${name} joined the game.`);
          }
        }
      }
      prevOpponentNamesRef.current = new Set(opponentNames);
      if (prevStatusRef.current === 'waiting' && data.gameStatus === 'active') {
        toast.success("Battle started!");
        track('match_started', { role: botHosted ? 'bot_host_joiner' : 'player', host_is_bot: botHosted, player_count: (data.gameState?.enemies?.length || 0) + 1, bot_count: (data.gameState?.enemies || []).filter((e: any) => e.isBot).length, human_count: (data.gameState?.enemies || []).filter((e: any) => !e.isBot).length + 1, grid_size: data.gameState?.gridSize, coins_to_win: data.gameState?.coinsToWin, specials_count: data.gameState?.specialMoves?.length || 0, is_rematch: !!data.rematch });
        if (data.challengeId) track('challenge_match_started', { kind: 'multiplayer', source: 'direct' });
      }
      if (prevStatusRef.current === 'active' && data.gameStatus === 'completed') {
        if (Array.isArray(data.executionLog) && data.executionLog.length > 0) {
          setFinalReplayPending(true);
        }
        const robots = data.gameState ? [data.gameState.playerRobot, ...(data.gameState.enemies || [])] : [];
        const top = Math.max(...robots.map((r: any) => r.coins || 0), 0);
        track('match_completed', { turns: data.currentTurn ?? data.gameState?.turnCount ?? 0, outcome: data.gameState?.playerRobot?.coins >= top ? (robots.filter((r: any) => r.coins === top).length > 1 ? 'tie' : 'win') : 'loss', player_coins: data.gameState?.playerRobot?.coins || 0, winner_coins: top, player_count: robots.length, bot_count: robots.filter((r: any) => r.isBot).length, host_is_bot: botHosted });
        if (data.challengeId) track('challenge_match_finished', { kind: 'multiplayer', source: 'direct', outcome: data.gameState?.playerRobot?.coins >= top ? 'win' : 'loss', player_coins: data.gameState?.playerRobot?.coins || 0, turns: data.currentTurn ?? data.gameState?.turnCount ?? 0 });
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
      setLockedCardTrashId(data.lockedCardTrashId || null);
      setPlayerLockStatus(data.playerLockStatus || []);
      setOutstandingInvites(prev => [...new Set([...(data.outstandingInvites || []), ...prev.filter(n => !opponentNames.includes(n))])]);
      if (data.maxPlayers) setMaxPlayers(data.maxPlayers);
      setBotHosted(!!data.botHosted);
      setHumansOnly(!!data.humansOnly);
      setRematch(data.rematch || null);
      setChallengeId(data.challengeId || null);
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
      navigate('/login', { state: { from: location } });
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
  // Faster while waiting in the game room, slower during a battle,
  // off once the game is over. Pauses in background tabs and
  // refetches on focus (see usePolling).
  // Presence heartbeat (rework of PR #65): while this game room is
  // visible, renew a lease so turn-ready pushes skip players who
  // are already looking at the game. Best-effort; failures ignored.
  useEffect(() => {
    if (!gameId || !token) return;
    const beat = () => {
      if (document.visibilityState !== 'visible') return;
      fetch(`${API_BASE_URL}/update-presence`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ gameId }),
      }).catch(() => {});
    };
    beat();
    const id = setInterval(beat, 30000);
    document.addEventListener('visibilitychange', beat);
    return () => { clearInterval(id); document.removeEventListener('visibilitychange', beat); };
  }, [gameId, token]);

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
            track('match_left', { status: gameStatus, host_is_bot: botHosted, player_count: (gameState?.enemies?.length || 0) + 1 });
            toast.success("You have left the game.");
            // Stay in the game room: refetch flips us to the join
            // view with the roster updated and Join Game restored.
            setGameState(null);
            await fetchGameState();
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
      track('rematch_opted_in', { surface: 'match_room', started: !!data.started, opt_ins: data.optIns?.length || 0 });
      if (data.started) track('rematch_started', { surface: 'match_room', opt_ins: data.optIns?.length || 0 });
      if (data.started) {
        toast.success("Everyone is in. Battle started!");
        prevStatusRef.current = 'active';
        setGameStatus('active');
        fetchGameState();
      } else {
        toast.success("You are in to play again. Waiting for the other operators.");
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
      if (!res.ok) throw new Error(data.message || "Play again failed");
      track('rematch_opted_in', { surface: 'completed_match', existing: !!data.existing });
      toast.success(data.existing ? "Play-again lobby is already open. You are in." : "Play-again lobby created. You are in; waiting for the other operators to opt in.");
      navigate(`/game/${data.publicId || data.gameId}`);
    } catch (e: any) {
      toast.error(e.message || "Play again failed");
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
      track('match_started', { role: botHosted ? 'bot_host_joiner' : 'host', host_is_bot: botHosted, player_count: (gameState?.enemies?.length || 0) + 1, bot_count: (gameState?.enemies || []).filter((e: any) => e.isBot).length, human_count: (gameState?.enemies || []).filter((e: any) => !e.isBot).length + 1, grid_size: gameState?.gridSize, coins_to_win: gameState?.coinsToWin, specials_count: gameState?.specialMoves?.length || 0, is_rematch: !!rematch });
      if (rematch) track('rematch_started', { surface: 'match_room', opt_ins: rematch.optIns?.length || 0 });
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

  const handleManageBots = async (action: 'add' | 'fill' | 'remove') => {
    try {
      const response = await fetch(`${API_BASE_URL}/manage-bots`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
        body: JSON.stringify({ gameId, action })
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.message || "Bot update failed");
      track('settings_changed', { setting: 'match_bots', action, human_count: data.humanCount, bot_count: data.botCount, surface: 'match_room' });
      toast.success(`Bots updated: ${data.humanCount} human(s), ${data.botCount} bot(s).`);
      fetchGameState();
    } catch (err: any) { toast.error(err.message); }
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
      track('match_cancelled', { status: gameStatus, player_count: (gameState?.enemies?.length || 0) + 1, host_is_bot: botHosted });
      navigate('/lobby');
    } catch (err: any) {
      setError(err.message);
      setIsLoading(false);
    }
  };

  const handleInvite = async (user: UserSearchResult) => {
    setPendingInvites(prev => prev.includes(user.username) ? prev : [...prev, user.username]);
    try {
      const response = await fetch(`${API_BASE_URL}/invite-player`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({ gameId: publicGameInfo?.numericGameId || parseInt(gameId!), targetUserId: user.userId })
      });
      if (response.ok) {
          track('invite_sent', { surface: 'match_room', player_count: (gameState?.enemies?.length || 0) + 1, outstanding_invites: outstandingInvites.length + 1 });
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
    } finally {
       setPendingInvites(prev => prev.filter(n => n !== user.username));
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
        navigate("/login", { state: { from: location } });
        return;
      }

      if (!response.ok) {
        const errData = await response.json();
        throw new Error(errData.message || "Failed to join game");
      }

      track('match_joined', { source: 'match_room_link', host_is_bot: !!(publicGameInfo?.hostIsBot || publicGameInfo?.botHosted), players_present: publicGameInfo?.players?.length || 0, status: publicGameInfo?.status || 'waiting' });
      track('invite_accepted', { source: 'match_room_link' });
      toast.success("Joined game successfully.");
      // Refetch instead of reloading the page: the private game-state
      // response replaces the public join screen with the game room.
      setPublicGameInfo(null);
      setIsLoading(true);
      await fetchGameState();
    } catch (err: any) {
      track('match_join_failed', { source: 'match_room_link', error_kind: 'request_failed' });
      toast.error(err.message);
      setIsLoading(false);
    }
  };

  if (isLoading) {
    return (
      <div className="h-full min-h-0 overflow-y-auto flex items-center justify-center bg-gradient-to-b from-slate-900 to-black text-white">
        Loading game...
      </div>
    );
  }

  if (error) {
    return (
      <div className="h-full min-h-0 overflow-y-auto flex items-center justify-center bg-gradient-to-b from-slate-900 to-black text-white p-4">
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
      const infoPlayers = publicGameInfo.players || [];
      const infoInvites: string[] = publicGameInfo.outstandingInvites || [];
      return (
        <div className="h-full min-h-0 overflow-y-auto flex items-center justify-center bg-[#020617] text-slate-100 font-rajdhani p-8">
          <div className="max-w-md w-full bg-slate-900 border border-slate-800 p-8 rounded-xl shadow-2xl space-y-6">
            <div className="text-center space-y-2">
              <h1 className="text-3xl font-orbitron font-black text-cyan-400">GAME ROOM</h1>
              <div className="text-xl font-bold uppercase tracking-widest text-fuchsia-400">{publicGameInfo.name}</div>
              <p className="text-slate-400 tracking-widest uppercase text-sm">
                {publicGameInfo.status === 'waiting' ? "Waiting for Combatants..." : publicGameInfo.status}
              </p>
              <div className="flex gap-2 pt-2">
                {publicGameInfo.status === 'waiting' && <CopyShareLinkButton shareId={publicGameInfo.publicId || String(gameId)} label="Copy invite link" className="flex-1 text-sm py-3" />}
                <button
                  type="button"
                  onClick={() => { setShowGameInfo(true); track('game_info_opened', { surface: 'match_room', status: gameStatus }); }}
                  className="flex-1 rounded bg-slate-800 px-3 py-3 text-sm font-black uppercase tracking-widest text-cyan-400 hover:bg-slate-700"
                >
                  Game Info
                </button>
              </div>
            </div>

            <div className="space-y-3">
              <h2 className="text-slate-500 uppercase text-xs font-bold tracking-tighter border-b border-slate-800 pb-1">Joined Operators</h2>
              <ul className="flex flex-col space-y-2">
                {infoPlayers.map((pl: any, i: number) => (
                  <li key={i} className="flex items-center gap-3 bg-slate-950 p-3 rounded border border-slate-800/50">
                    <div className="w-2 h-2 rounded-full" style={{ backgroundColor: getColorHex(pl.color) }}></div>
                    <span className="inline-flex max-w-full min-w-0 flex-nowrap items-center gap-1.5"><UserAvatar username={pl.username} robotShape={pl.robotShape} patternPreset={pl.patternPreset} patternScale={pl.patternScale} patternBg={pl.patternBg} patternFg={pl.patternFg} color={pl.color} sizeClass="h-6 w-6" /><span className="min-w-0 truncate"><ProfileLink username={pl.username} className="font-bold" /></span><PlayerTags isHost={!!pl.isHost} isBot={pl.isBot} name={pl.username} /></span>
                  </li>
                ))}
                {infoInvites.map((username: string, i: number) => (
                  <li key={`invite-${i}`} className="flex items-center gap-3 bg-slate-950/20 p-3 rounded border border-dashed border-slate-700/30">
                    <div className="w-2 h-2 rounded-full bg-slate-700 motion-safe:animate-pulse"></div>
                    <span className="font-bold text-slate-400 italic">Invited: {username}</span>
                  </li>
                ))}
              </ul>
            </div>

            {publicGameInfo.status === 'waiting' ? (
                <button
                    onClick={handleJoinGame}
                    className="w-full bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-orbitron font-black py-3 rounded transition-all neon-glow-cyan"
                >
                    JOIN GAME
                </button>
            ) : publicGameInfo.status === 'completed' ? (
                <div className="space-y-4 text-left">
                    <p className="text-center text-slate-400 text-sm font-bold uppercase tracking-widest">
                        Game completed
                    </p>
                    <ol className="flex flex-col space-y-1" aria-label="Standings">
                        {infoPlayers.map((pl: any, i: number) => (
                            <li key={i} className="flex justify-between text-sm bg-slate-950 px-3 py-2 rounded border border-slate-800">
                                <span className="inline-flex max-w-full min-w-0 flex-nowrap items-center gap-1.5"><span>{i + 1}.</span><UserAvatar username={pl.username} robotShape={pl.robotShape} patternPreset={pl.patternPreset} patternScale={pl.patternScale} patternBg={pl.patternBg} patternFg={pl.patternFg} color={pl.color} sizeClass="h-6 w-6" /><span className="min-w-0 truncate"><ProfileLink username={pl.username} className="font-bold text-slate-200" /></span><PlayerTags isHost={!!pl.isHost} isBot={pl.isBot} name={pl.username} /></span>
                                <span className="text-cyan-300 font-bold">{pl.coins ?? 0} coins</span>
                            </li>
                        ))}
                    </ol>
                    <GamePlayback history={publicGameInfo.history || []} gridSize={publicGameInfo.gridSize || 12}
                      board={{ gridSize: publicGameInfo.gridSize, coinsToWin: publicGameInfo.coinsToWin, walls: publicGameInfo.walls || [], hazards: publicGameInfo.hazards || [], specialMoves: publicGameInfo.specialMoves }} />
                </div>
            ) : (
                <div className="space-y-3 text-center">
                    <p role="status" className="text-slate-200 text-base font-bold">
                        This game has already started.
                    </p>
                    <p className="text-slate-400 text-sm">
                        You are not a player in this game, so there is nothing to join here. Head to the lobby to find or start another game.
                    </p>
                </div>
            )}

            <button onClick={() => navigate('/lobby')} className="w-full text-slate-500 hover:text-slate-300 transition-colors uppercase text-sm font-bold tracking-widest">
                Back to Lobby
            </button>
          </div>
          <MatchRoomGameInfo
            isOpen={showGameInfo}
            onClose={() => setShowGameInfo(false)}
            name={publicGameInfo.name}
            status={publicGameInfo.status}
            specialMoves={publicGameInfo.specialMoves}
            cardHandSize={publicGameInfo.cardHandSize}
            enabledCards={publicGameInfo.enabledCards}
            enabledHazards={publicGameInfo.enabledHazards}
            gridSize={publicGameInfo.gridSize}
            coinsToWin={publicGameInfo.coinsToWin}
            maxPlayers={publicGameInfo.maxPlayers}
            players={infoPlayers.map((pl: any) => ({ username: pl.username, isHost: !!pl.isHost, isBot: !!pl.isBot }))}
            invites={infoInvites}
          />
        </div>
      );
  }

  if (gameStatus === 'waiting') {
    const isHost = gameState?.playerRobot.role === 'PLAYER_1';
    const canStart = isHost || botHosted;
    const allPlayers = [gameState?.playerRobot, ...(gameState?.enemies || [])];

    return (
      <div className="h-full min-h-0 overflow-y-auto flex flex-col items-center justify-center bg-[#020617] text-slate-100 font-rajdhani p-8">
        <div className="max-w-md w-full bg-slate-900 border border-slate-800 p-8 rounded-xl shadow-2xl space-y-8">
          <div className="text-center">
            <h1 className="text-3xl font-orbitron font-black text-cyan-400 mb-2">GAME ROOM</h1>
            {gameName && <div className="text-fuchsia-400 font-bold uppercase tracking-widest text-lg mb-2">{gameName}</div>}
            <p className="text-slate-400 tracking-widest uppercase text-sm">{rematch ? "Play-again lobby — opt in to play" : "Waiting for Combatants..."}</p>
            <p className="text-slate-500 text-sm mt-2">{rematch ? "The board opens once the new game starts. It starts automatically when every operator has opted in, or the host can start it once at least 2 are in." : botHosted ? "Bot-hosted game. It starts automatically about 30 minutes after the first operator joins, or when full. You can start it now." : "The board opens once the host initializes the battle."}</p>
            <p className="text-slate-400 text-sm mt-2">
              Constant moves: {specialMovesLabel(gameState?.specialMoves)}
              <br />Cards: {cardHandLabel(gameState?.cardHandSize, gameState?.enabledCards)}
            </p>
            <div className="mt-4 space-y-2">
              <div className="flex gap-2">
                <CopyShareLinkButton shareId={publicId || String(gameId)} label="Copy invite link" className="flex-1 text-sm py-3" />
                <button
                  type="button"
                  onClick={() => { setShowGameInfo(true); track('game_info_opened', { surface: 'match_room', status: gameStatus }); }}
                  className="flex-1 rounded bg-slate-800 px-3 py-3 text-sm font-black uppercase tracking-widest text-cyan-400 hover:bg-slate-700"
                >
                  Game Info
                </button>
              </div>
              <p className="text-slate-500 text-xs">Send this link to anyone you want in this game. They will land here to join before the battle starts.</p>
            </div>
          </div>

          <div className="space-y-4">
            <h2 className="text-slate-500 uppercase text-xs font-bold tracking-tighter border-b border-slate-800 pb-1">Joined Operators</h2>
            {allPlayers.map((p, i) => p && (
              <div key={i} className="flex items-center gap-3 bg-slate-950 p-3 rounded border border-slate-800/50">
                <div className="w-2 h-2 rounded-full" style={{ backgroundColor: getColorHex(p.color) }}></div>
                <span className="inline-flex max-w-full min-w-0 flex-nowrap items-center gap-1.5"><UserAvatar username={p.name} avatarUrl={p.avatarUrl} patternPreset={p.patternPreset} robotShape={p.robotShape} patternScale={p.patternScale} patternBg={p.patternBg} patternFg={p.patternFg} sizeClass="h-6 w-6" /><span className="min-w-0 truncate"><ProfileLink username={p.name} className="font-bold" /></span><PlayerTags isHost={p.role === 'PLAYER_1'} isBot={(p as any).isBot} name={p.name} /></span>
                {rematch && (
                  <span className={`ml-auto text-[10px] px-2 py-0.5 rounded border font-black ${rematch.optIns?.includes((p as any).userId) ? "bg-emerald-900/30 text-emerald-400 border-emerald-500/30" : "bg-slate-800 text-slate-400 border-slate-600"}`}>
                    {rematch.optIns?.includes((p as any).userId) ? "OPTED IN" : "NOT IN YET"}
                  </span>
                )}
              </div>
            ))}
            {outstandingInvites.map((username, i) => (
               <div key={`invite-${i}`} className="flex items-center gap-3 bg-slate-950/20 p-3 rounded border border-dashed border-slate-700/30">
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
              Opt in to play again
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
                    <button onClick={() => handleInvite(f)} disabled={outstandingInvites.includes(f.username) || pendingInvites.includes(f.username)}
                      className="ml-auto text-[10px] bg-cyan-900/50 hover:bg-cyan-800 disabled:opacity-50 text-cyan-400 px-2 py-1 rounded border border-cyan-500/30 font-bold uppercase tracking-wider">
                      {outstandingInvites.includes(f.username) ? "SENT" : pendingInvites.includes(f.username) ? "PENDING" : "INVITE"}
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
                    if (pendingInvites.includes(user.username)) return <span className="text-[10px] text-slate-500 font-bold">PENDING</span>;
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

          {isHost && !humansOnly && !rematch && (
            <div className="flex flex-wrap gap-2" aria-label="Bot controls">
              <button type="button" onClick={() => handleManageBots('add')} className="flex-1 rounded bg-amber-900/40 border border-amber-500/40 text-amber-300 font-bold py-2 px-2 uppercase tracking-wider text-[11px]">Add bot</button>
              <button type="button" onClick={() => handleManageBots('fill')} className="flex-1 rounded bg-amber-900/40 border border-amber-500/40 text-amber-300 font-bold py-2 px-2 uppercase tracking-wider text-[11px]">Fill with bots</button>
              <button type="button" onClick={() => handleManageBots('remove')} className="flex-1 rounded bg-slate-800 border border-slate-600 text-slate-300 font-bold py-2 px-2 uppercase tracking-wider text-[11px]">Remove bot</button>
            </div>
          )}
          <div className="flex flex-col gap-3">
            {canStart ? (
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
                {rematch ? "Waiting for every operator to opt in — the new game starts automatically." : botHosted ? "Bot-hosted game. It starts automatically about 30 minutes after the first operator joins, or when full. You can start it now." : "Waiting for host to initialize..."}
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
        <MatchRoomGameInfo
          isOpen={showGameInfo}
          onClose={() => setShowGameInfo(false)}
          name={gameName}
          status={gameStatus}
          specialMoves={gameState?.specialMoves}
          cardHandSize={gameState?.cardHandSize}
          enabledCards={gameState?.enabledCards}
          enabledHazards={gameState?.hazards ? [...new Set(gameState.hazards.map((h: any) => h.type))] : null}
          gridSize={gameState?.gridSize}
          coinsToWin={gameState?.coinsToWin}
          maxPlayers={maxPlayers}
          players={allPlayers.filter(Boolean).map((pl: any) => ({ username: pl.name, isHost: pl.role === 'PLAYER_1', isBot: !!pl.isBot }))}
          invites={outstandingInvites}
        />
        <Modal
          isOpen={showTerminateModal}
          onClose={() => setShowTerminateModal(false)}
          title={<span className="text-red-500 font-black uppercase">Terminate Session?</span>}
        >
          <div className="p-6 text-center space-y-4">
            <p className="text-slate-300 text-sm">
              Are you sure you want to terminate this game? This will cancel the game for everyone and cannot be undone.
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
        <div className="h-full min-h-0 flex items-center justify-center bg-[#020617] text-slate-100 font-rajdhani p-4">
          <div className="max-w-md w-full max-h-[90dvh] min-h-0 flex flex-col bg-slate-900 border border-red-900/50 rounded-xl shadow-2xl">
           <div className="min-h-0 flex-grow overflow-y-auto custom-scrollbar p-8 space-y-6 text-center">
            <h1 className="text-3xl font-orbitron font-black text-red-500">
                {isAbandoned ? "GAME ABANDONED" : "GAME TERMINATED"}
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
        </div>
      );
  }

  if (gameStatus === 'completed' && gameState && !finalReplayPending) {
    const standings = [gameState.playerRobot, ...(gameState.enemies || [])]
      .slice().sort((a: any, b: any) => (b.coins || 0) - (a.coins || 0));
    const winner = standings[0];
    return (
      <div className="h-full min-h-0 flex items-center justify-center bg-[#020617] text-slate-100 font-rajdhani p-4">
        <div data-testid="match-completed-panel" className="max-w-md w-full max-h-[90dvh] min-h-0 flex flex-col bg-slate-900 border border-slate-800 rounded-xl shadow-2xl">
         <div data-testid="match-completed-scroll" className="relative min-h-0 flex-grow overflow-y-auto custom-scrollbar p-8 space-y-6">
          <div className="flex justify-end -mb-4"><NotificationDropdown /></div>
          <div className="text-center space-y-2">
            <h1 className="text-3xl font-orbitron font-black text-fuchsia-400">GAME COMPLETED</h1>
            {gameName && <div className="font-bold uppercase tracking-widest text-slate-300">{gameName}</div>}
            {winner && <p role="status" className="text-slate-400">{winner.name} wins</p>}
          </div>
          <ol className="space-y-1" aria-label="Final standings">
            {standings.map((r: any, i: number) => (
              <li key={r.id || i} className="flex justify-between text-sm bg-slate-950 px-3 py-2 rounded border border-slate-800">
                <span className="font-bold text-slate-200">{i + 1}. <ProfileLink username={r.name} /></span>
                <span className="text-cyan-300 font-bold">{r.coins ?? 0} coins</span>
              </li>
            ))}
          </ol>
          <GamePlayback history={history || []} gridSize={gameState.gridSize || 12} board={gameState} />
          <div className="flex flex-wrap gap-3">
            <button onClick={handleCreateRematch} disabled={rematchBusy}
              className="flex-1 bg-fuchsia-600 hover:bg-fuchsia-500 disabled:opacity-50 text-white font-orbitron font-black py-3 rounded uppercase tracking-widest text-sm">
              {rematchBusy ? "Opening play-again lobby..." : "Play again"}
            </button>
            <ChallengeButton kind="multiplayer" gameId={numericGameId ?? gameId} reshared={!!challengeId} className="flex-1 py-3 text-sm" />
          </div>
          <p className="text-slate-500 text-xs text-center">Play again uses the same settings and everyone from this game must opt in. Challenge someone sends a link with this result and a seat against you.</p>
          <button onClick={() => navigate('/lobby')} className="w-full min-h-[44px] text-slate-500 hover:text-slate-300 uppercase text-sm font-bold tracking-widest">
            Back to Lobby
          </button>
         </div>
        </div>
      </div>
    );
  }

  if (!gameState) {
    return (
      <div className="h-full min-h-0 overflow-y-auto flex items-center justify-center bg-gradient-to-b from-slate-900 to-black text-white">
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
        onFinalReplayComplete={() => setFinalReplayPending(false)}
        onStartGame={handleStartGame}
        history={history}
        hasLockedMoves={hasLockedMoves}
        lockedMoves={lockedMoves}
        lockedCardTrashId={lockedCardTrashId}
        playerLockStatus={playerLockStatus}
        gameName={gameName}
        shareId={publicId || gameId}
        numericGameId={numericGameId}
        challengeReshared={!!challengeId}
    />
  );
};

export default GameRoom;


/**
 * Mission details for the game room: status, specials, hazards
 * included, arena settings, and the operator/invitee roster as a
 * column (same on desktop and mobile).
 */
function MatchRoomGameInfo({
  isOpen, onClose, name, status, specialMoves, cardHandSize, enabledCards, enabledHazards,
  gridSize, coinsToWin, maxPlayers, players, invites,
}: {
  isOpen: boolean;
  onClose: () => void;
  name?: string | null;
  status?: string;
  specialMoves?: unknown;
  cardHandSize?: unknown;
  enabledCards?: unknown;
  enabledHazards?: string[] | null;
  gridSize?: number | null;
  coinsToWin?: number | null;
  maxPlayers?: number | null;
  players: { username: string; isHost?: boolean; isBot?: boolean }[];
  invites: string[];
}) {
  const hazardLabels = enabledHazards
    ? HAZARD_OPTIONS.filter((h) => enabledHazards.includes(h.id)).map((h) => h.label.replace(" (Required)", ""))
    : null;
  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Game Info" className="max-w-lg max-h-[85vh]">
      <div className="p-4 overflow-y-auto max-h-[calc(85vh-4rem)] space-y-4 text-sm text-slate-300">
        <dl className="grid grid-cols-2 gap-x-4 gap-y-2">
          <dt className="font-bold text-slate-400">Game</dt>
          <dd>{name || "Multiplayer game"}</dd>
          <dt className="font-bold text-slate-400">Status</dt>
          <dd className="capitalize">{status || "waiting"}</dd>
          <dt className="font-bold text-slate-400">Constant moves</dt>
          <dd>{specialMovesLabel(specialMoves)}</dd>
          <dt className="font-bold text-slate-400">Cards</dt>
          <dd>{cardHandLabel(cardHandSize, enabledCards)}</dd>
          <dt className="font-bold text-slate-400">Hazards included</dt>
          <dd>{hazardLabels ? (hazardLabels.length ? hazardLabels.join(", ") : "None") : "All"}</dd>
          {gridSize ? (<><dt className="font-bold text-slate-400">Grid</dt><dd>{gridSize} x {gridSize}</dd></>) : null}
          {coinsToWin ? (<><dt className="font-bold text-slate-400">Coins to win</dt><dd>{coinsToWin}</dd></>) : null}
          {maxPlayers ? (<><dt className="font-bold text-slate-400">Max operators</dt><dd>{maxPlayers}</dd></>) : null}
          <dt className="font-bold text-slate-400">Turn order</dt>
          <dd>Interleaved: slot 1 for every robit in player order, then slot 2, and so on. Rotators and magnets resolve once per register, after every robit has run that register, so player order never puts one move before a hazard effect and another after it.</dd>
        </dl>
        <div>
          <h3 className="font-black uppercase tracking-widest text-slate-400 text-xs mb-2">Operators</h3>
          <ul className="flex flex-col space-y-1">
            {players.map((player, i) => (
              <li key={i} className="flex items-center gap-2">
                <span className="inline-flex max-w-full min-w-0 flex-nowrap items-center gap-1.5"><UserAvatar username={player.username} sizeClass="h-6 w-6" /><span className="min-w-0 truncate" title={player.username}><ProfileLink username={player.username} className="font-bold text-slate-100" /></span><PlayerTags isHost={!!player.isHost} isBot={player.isBot} name={player.username} /></span>
              </li>
            ))}
            {invites.map((username, i) => (
              <li key={`invite-${i}`} className="flex items-center justify-between gap-2">
                <span className="font-bold text-slate-400 italic">{username}</span>
                <span className="text-[10px] font-black uppercase tracking-widest text-slate-500">Invited</span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </Modal>
  );
}
