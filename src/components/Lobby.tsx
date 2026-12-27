// src/components/Lobby.tsx
import React, { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../contexts/AuthContext";
import { Play, Plus, Users } from "lucide-react";
import { API_BASE_URL } from "../game/utils";
import Nav from "./Nav";
import GameCard, { GameCardData } from "./GameCard";
import { GAME_DEFAULTS } from "../game/defaults";
import CreateGameModal from "./CreateGameModal";
import FriendsPanel from "./FriendsPanel";
import { toast } from "sonner";
import { usePolling, POLL_INTERVALS } from "../hooks/usePolling";
import { bucketCount, track, trackOncePerPageLoad } from "../analytics";

const Lobby: React.FC = () => {
  const { user, token, logout } = useAuth();
  const navigate = useNavigate();
  const [availableGames, setAvailableGames] = useState<GameCardData[]>([]);
  const [myGames, setMyGames] = useState<GameCardData[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [joiningGameId, setJoiningGameId] = useState<number | null>(null);

  // `silent` polls refresh the list in the background without flashing
  // the loading spinner or wiping the list behind an error banner.
  const fetchGames = async (silent = false) => {
    if (!silent) {
      setIsLoading(true);
      setError(null);
    }
    try {
      const response = await fetch(`${API_BASE_URL}/list-games`, {
        headers: {
          Authorization: `Bearer ${token}`,
        },
        // Polling only auto-updates if responses are never cached.
        cache: "no-store",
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
      if (!silent) {
        const available = data.availableGames || [];
        trackOncePerPageLoad("lobby-counts", "lobby_viewed", {
          open_games_bucket: bucketCount(available.length),
          my_games_bucket: bucketCount((data.myGames || []).length),
          bot_hosted_open_bucket: bucketCount(available.filter((g: any) => g.hostIsBot).length),
          human_hosted_open_bucket: bucketCount(available.filter((g: any) => !g.hostIsBot).length),
          authenticated: true,
        });
      }
    } catch (err: any) {
      if (!silent) { setError(err.message); track("api_error", { surface: "lobby_list", error_kind: "request_failed" }); }
    } finally {
      if (!silent) setIsLoading(false);
    }
  };

  useEffect(() => {
    // lobby_viewed fires after first list load with counts (above).
    fetchGames();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // New joinable games (and changes to your own) appear without a
  // manual refresh; pauses in background tabs, refetches on focus.
  usePolling(() => fetchGames(true), POLL_INTERVALS.lobby);

  const handleCreateGame = async (settings?: { gridSize: number; coinsToWin: number; maxPlayers: number; enabledHazards: string[]; turnSequencing: "SEQUENTIAL" | "INTERLEAVED"; turnDeadlineHours?: number; specialMoves?: string[]; cardHandSize?: number; enabledCards?: string[]; humansOnly?: boolean; fillWithBots?: boolean }) => {
    setIsLoading(true);
    track("match_create_started", { surface: "lobby" });
    try {
      const queryParams = new URLSearchParams(window.location.search);
      const gridSize = settings?.gridSize || queryParams.get("gridSize") || GAME_DEFAULTS.gridSize;
      const coinsToWin = settings?.coinsToWin || queryParams.get("coinsToWin") || GAME_DEFAULTS.coinsToWin;
      const maxPlayers = settings?.maxPlayers || GAME_DEFAULTS.maxPlayers;
      const enabledHazards = settings?.enabledHazards || [...GAME_DEFAULTS.enabledHazards];
      const turnSequencing = settings?.turnSequencing || GAME_DEFAULTS.turnSequencing;
      const turnDeadlineHours = settings?.turnDeadlineHours || GAME_DEFAULTS.turnDeadlineHours;
      const specialMoves = settings?.specialMoves || [...GAME_DEFAULTS.specialMoves];
      const cardHandSize = settings?.cardHandSize ?? GAME_DEFAULTS.cardHandSize;
      const enabledCards = settings?.enabledCards ?? [...GAME_DEFAULTS.enabledCards];
      
      let url = `${API_BASE_URL}/create-game`;
      const params = new URLSearchParams();
      if (gridSize) params.append("gridSize", gridSize.toString());
      if (coinsToWin) params.append("coinsToWin", coinsToWin.toString());
      if (maxPlayers) params.append("maxPlayers", maxPlayers.toString());
      if (enabledHazards && enabledHazards.length > 0) params.append("enabledHazards", enabledHazards.join(","));
      if (turnSequencing) params.append("turnSequencing", turnSequencing);
      if (turnDeadlineHours) params.append("turnDeadlineHours", turnDeadlineHours.toString());
      // Always send, even when empty: "" means the host chose no
      // specials, while omitting it would default to Shoot + Shield.
      params.append("specialMoves", specialMoves.join(","));
      params.append("cardHandSize", String(cardHandSize));
      params.append("enabledCards", enabledCards.join(","));
      if (settings?.humansOnly) params.append("humansOnly", "true");
      if (settings?.fillWithBots) params.append("fillWithBots", "true");
      
      if (params.toString()) {
          url += `?${params.toString()}`;
      }
      
      const controller = new AbortController();
      const id = setTimeout(() => controller.abort(), 15000); // 15s timeout

      const response = await fetch(url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ userId: user?.userId }),
        signal: controller.signal
      });
      clearTimeout(id);

      if (response.status === 401) {
        logout();
        navigate("/login");
        return;
      }

      if (!response.ok) {
        const errText = await response.text();
        console.error("Create game failed. Status:", response.status, "Body:", errText);
        let errData;
        try { errData = JSON.parse(errText); } catch(e) { errData = { message: errText }; }
        throw new Error(errData.message || "Failed to create game");
      }

      const data = await response.json();
      track("match_created", {
        grid_size: Number(gridSize), max_players: Number(maxPlayers),
        coins_to_win: Number(coinsToWin), hazards_count: enabledHazards.length,
        specials_count: specialMoves.length,
        specials: specialMoves.map((m) => String(m).toLowerCase()).join("+") || "none",
        hazards: enabledHazards.map((h) => String(h).toLowerCase()).join("+") || "none",
        turn_sequencing: String(turnSequencing).toLowerCase(),
        turn_deadline_hours: Number(turnDeadlineHours),
        card_hand_size: cardHandSize,
        humans_only: !!settings?.humansOnly, fill_with_bots: !!settings?.fillWithBots,
        source: "lobby",
      });
      setIsLoading(false);
      toast.success("Game created. Waiting for combatants...");
      // Navigate to the new game room
      navigate(`/game/${data.gameId}`);
    } catch (err: any) {
      setError(err.message);
      setIsLoading(false);
      track("match_create_failed", { surface: "lobby", error_kind: "request_failed" });
    }
  };

  const handleJoinGame = async (gameId: number) => {
    if (joiningGameId !== null) return;
    const joining = availableGames.find((g) => g.gameId === gameId);
    setJoiningGameId(gameId);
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

      track("match_joined", {
        source: "lobby", host_is_bot: !!joining?.hostIsBot,
        players_present: joining?.playersCount ?? 0,
        human_count: joining?.humanCount ?? 0, bot_count: joining?.botCount ?? 0,
        status: joining?.status ?? "unknown", current_turn: joining?.currentTurn ?? 0,
      });
      toast.success("Joined game successfully.");
      navigate(`/game/${gameId}`);
    } catch (err: any) {
      setError(err.message);
      track("match_join_failed", { source: "lobby", host_is_bot: !!joining?.hostIsBot, error_kind: "request_failed" });
      toast.error(err.message || "Failed to join game");
      setJoiningGameId(null);
      // The game may have filled up or started; refresh the list so
      // the stale card doesn't invite another doomed click.
      fetchGames(true);
    }
  };

  return (
    <div className="min-h-screen bg-[#020617] text-slate-100 font-rajdhani p-4 md:p-8 flex flex-col items-center">
      <Nav />
      <div className="max-w-6xl w-full space-y-8">
        <div className="flex justify-between items-center border-b border-slate-800 pb-4">
          <div>
            <h1 className="text-4xl font-orbitron font-black text-cyan-400">
              LOBBY
            </h1>
            <p className="text-slate-400 uppercase tracking-widest">
              Welcome, Operator {user?.username}
            </p>
          </div>
          {/* No manual refresh button: the list polls every 5s,
              refetches on focus, and bypasses cache, so new games,
              joins, and status changes appear on their own. */}
          <span className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-widest text-slate-500" role="status">
            <span className="h-2 w-2 rounded-full bg-emerald-400 motion-safe:animate-pulse" aria-hidden="true" />
            Live
          </span>
        </div>

        {error && (
          <div className="bg-red-900/20 border border-red-500 text-red-200 p-4 rounded-md">
            {error}
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
          <div className="space-y-6">
          {/* Create Game Card */}
          <div
            className="bg-slate-900/50 border border-dashed border-slate-700 rounded-xl p-6 flex flex-col items-center justify-center gap-4 hover:bg-slate-800/50 transition-colors cursor-pointer group"
            onClick={() => { track("cta_clicked", { cta: "create_match", surface: "lobby", authenticated: true }); setIsCreateModalOpen(true); }}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setIsCreateModalOpen(true); } }}
            aria-label="Create Game"
          >
            <div className="w-16 h-16 rounded-full bg-cyan-900/30 flex items-center justify-center text-cyan-400 group-hover:scale-110 transition-transform">
              <Plus size={32} />
            </div>
            <span className="font-bold text-lg text-cyan-400 group-hover:text-cyan-300 uppercase tracking-tighter">
              Create Game
            </span>
          </div>

          <FriendsPanel />
          </div>

          {/* Game List Column */}
          <div className="lg:col-span-2 space-y-8">
            {/* My Games Section */}
            {myGames.length > 0 && (
              <div className="space-y-4">
                <h2 className="text-xl font-bold text-fuchsia-400 uppercase tracking-wide flex items-center gap-2">
                  <Play size={20} fill="currentColor" /> Your Active Games
                </h2>
                <div className="grid gap-3 xl:grid-cols-2">
                  {myGames.map((game) => (
                    <GameCard
                      key={game.gameId}
                      game={game}
                      isJoined={true}
                      onAction={() => navigate(`/game/${game.gameId}`)}
                    />
                  ))}
                </div>
              </div>
            )}

            {/* Available Games Section */}
            <div className="space-y-4">
              <h2 className="text-xl font-bold text-slate-300 uppercase tracking-wide flex items-center gap-2">
                <Users size={20} /> Open Games
              </h2>

              {availableGames.length === 0 ? (
                <div className="text-slate-500 italic text-center py-8 bg-slate-900/30 rounded-lg border border-slate-800 border-dashed">
                  No open games. Start a new game.
                </div>
              ) : (
                <div className="grid gap-3 xl:grid-cols-2">
                  {availableGames.map((game) => (
                    <GameCard
                      key={game.gameId}
                      game={game}
                      isJoined={false}
                      actionLabel={joiningGameId === game.gameId ? "JOINING..." : undefined}
                      onAction={() => handleJoinGame(game.gameId)}
                    />
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
      
      <CreateGameModal 
        isOpen={isCreateModalOpen}
        onClose={() => setIsCreateModalOpen(false)}
        onCreate={handleCreateGame}
        isLoading={isLoading}
      />
    </div>
  );
};

export default Lobby;
