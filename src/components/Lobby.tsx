// src/components/Lobby.tsx
import React, { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../contexts/AuthContext";
import { Play, Plus, RefreshCw, Users } from "lucide-react";
import { API_BASE_URL } from "../../constants";
import Nav from "./Nav";

interface Game {
  gameId: number;
  name?: string;
  status: string;
  currentTurn: number;
  playersCount: number; // Count of players from API
  createdAt: string;
  lastTurnAt?: string;
  hostName?: string;
}

const Lobby: React.FC = () => {
  const { user, token, logout } = useAuth();
  const navigate = useNavigate();
  const [availableGames, setAvailableGames] = useState<Game[]>([]);
  const [myGames, setMyGames] = useState<Game[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fetchGames = async () => {
    setIsLoading(true);
    setError(null);
    try {
      const response = await fetch(`${API_BASE_URL}/list-games`, {
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });

      if (response.status === 401) {
        logout();
        navigate("/login");
        return;
      }

      if (!response.ok) throw new Error("Failed to fetch games");
      const data = await response.json();
      setAvailableGames(data.availableGames || []);
      setMyGames(data.myGames || []);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchGames();
  }, []);

  const handleCreateGame = async () => {
    setIsLoading(true);
    try {
      const response = await fetch(`${API_BASE_URL}/create-game`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ userId: user?.userId }),
      });

      if (response.status === 401) {
        logout();
        navigate("/login");
        return;
      }

      if (!response.ok) {
        const errData = await response.json();
        throw new Error(errData.message || "Failed to create game");
      }

      const data = await response.json();
      // Navigate to the new game room
      navigate(`/game/${data.gameId}`);
    } catch (err: any) {
      setError(err.message);
      setIsLoading(false);
    }
  };

  const handleJoinGame = async (gameId: number) => {
    setIsLoading(true);
    try {
      const response = await fetch(`${API_BASE_URL}/join-game`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ gameId, userId: user?.userId }),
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

      navigate(`/game/${gameId}`);
    } catch (err: any) {
      setError(err.message);
      setIsLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#020617] text-slate-100 font-rajdhani p-4 md:p-8 flex flex-col items-center">
      <Nav />
      <div className="max-w-4xl w-full space-y-8">
        <div className="flex justify-between items-center border-b border-slate-800 pb-4">
          <div>
            <h1 className="text-4xl font-orbitron font-black text-cyan-400">
              LOBBY
            </h1>
            <p className="text-slate-400 uppercase tracking-widest">
              Welcome, Operator {user?.username}
            </p>
          </div>
          <button
            onClick={fetchGames}
            className="p-2 bg-slate-800 rounded hover:bg-slate-700 text-cyan-400 transition-colors"
            title="Refresh List"
          >
            <RefreshCw size={20} className={isLoading ? "animate-spin" : ""} />
          </button>
        </div>

        {error && (
          <div className="bg-red-900/20 border border-red-500 text-red-200 p-4 rounded-md">
            {error}
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {/* Create Game Card */}
          <div
            className="bg-slate-900/50 border border-dashed border-slate-700 rounded-xl p-6 flex flex-col items-center justify-center gap-4 hover:bg-slate-800/50 transition-colors cursor-pointer group"
            onClick={handleCreateGame}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => e.key === 'Enter' && handleCreateGame()}
          >
            <div className="w-16 h-16 rounded-full bg-cyan-900/30 flex items-center justify-center text-cyan-400 group-hover:scale-110 transition-transform">
              <Plus size={32} />
            </div>
            <span className="font-bold text-lg text-cyan-400 group-hover:text-cyan-300 uppercase tracking-tighter">
              Initialize Match
            </span>
          </div>

          {/* Game List Column */}
          <div className="md:col-span-2 space-y-8">
            {/* My Games Section */}
            {myGames.length > 0 && (
              <div className="space-y-4">
                <h2 className="text-xl font-bold text-fuchsia-400 uppercase tracking-wide flex items-center gap-2">
                  <Play size={20} fill="currentColor" /> Your Active Signals
                </h2>
                <div className="grid gap-3">
                  {myGames.map((game) => (
                    <div
                      key={game.gameId}
                      className="bg-slate-900 border border-fuchsia-500/30 p-4 rounded-lg flex flex-col md:flex-row justify-between items-start md:items-center gap-4 hover:border-fuchsia-500 transition-colors shadow-[0_0_15px_rgba(217,70,239,0.1)]"
                    >
                      <div className="flex-grow">
                        <div className="flex items-center gap-2 mb-1">
                          <div className="font-bold text-fuchsia-100 text-lg uppercase tracking-tight">
                            {game.name || `Match #${game.gameId}`}
                          </div>
                          {game.hostName && (
                            <span className="text-[10px] bg-slate-800 text-slate-400 px-1.5 py-0.5 rounded border border-slate-700">
                              HOST: {game.hostName}
                            </span>
                          )}
                        </div>
                        <div className="text-xs text-slate-400 uppercase tracking-wider font-bold flex flex-wrap gap-x-3 gap-y-1">
                          <span>Turn {game.currentTurn}</span>
                          <span className="text-slate-600">•</span>
                          <span>{game.playersCount}/4 Ops</span>
                          <span className="text-slate-600">•</span>
                          <span
                            className={
                              game.status === "active"
                                ? "text-emerald-400"
                                : "text-yellow-400"
                            }
                          >
                            {game.status}
                          </span>
                          {game.lastTurnAt && (
                            <>
                              <span className="text-slate-600">•</span>
                              <span title={new Date(game.lastTurnAt).toLocaleString()}>
                                Last Act: {new Date(game.lastTurnAt).toLocaleTimeString([], {hour: '2-digit', minute:'2-digit'})}
                              </span>
                            </>
                          )}
                        </div>
                      </div>
                      <button
                        onClick={() => navigate(`/game/${game.gameId}`)}
                        className="bg-fuchsia-600 hover:bg-fuchsia-500 text-white px-6 py-2 rounded font-black transition-all transform active:scale-95 w-full md:w-auto"
                      >
                        RE-ENTER
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Available Games Section */}
            <div className="space-y-4">
              <h2 className="text-xl font-bold text-slate-300 uppercase tracking-wide flex items-center gap-2">
                <Users size={20} /> Open Signals
              </h2>

              {availableGames.length === 0 ? (
                <div className="text-slate-500 italic text-center py-8 bg-slate-900/30 rounded-lg border border-slate-800 border-dashed">
                  No active signals detected. Start a new match.
                </div>
              ) : (
                <div className="grid gap-3">
                  {availableGames.map((game) => (
                    <div
                      key={game.gameId}
                      className="bg-slate-900 border border-slate-800 p-4 rounded-lg flex justify-between items-center hover:border-cyan-500/50 transition-colors"
                    >
                      <div>
                        <div className="font-bold text-cyan-100 text-lg uppercase tracking-tight">
                          {game.name || `Match #${game.gameId}`}
                        </div>
                        <div className="text-xs text-slate-400 uppercase tracking-wider font-bold">
                          {game.playersCount}/4 Operators • Waiting
                        </div>
                      </div>
                      <button
                        onClick={() => handleJoinGame(game.gameId)}
                        className="bg-slate-800 hover:bg-emerald-600 text-emerald-400 hover:text-white px-6 py-2 rounded font-black transition-all transform active:scale-95"
                      >
                        JOIN
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default Lobby;
