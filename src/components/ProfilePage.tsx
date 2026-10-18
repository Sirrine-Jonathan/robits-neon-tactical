import React, { useState, useEffect } from "react";
import { useAuth } from "../contexts/AuthContext";
import Nav from "./Nav";
import {
  User,
  Mail,
  Shield,
  Calendar,
  Award,
  Play,
  ChevronRight,
  History,
  Trophy,
  Target,
  Save,
  RotateCw,
  Palette,
  Shapes,
  Type,
} from "lucide-react";
import { API_BASE_URL, ROBOT_COLORS, ROBOT_SHAPES, ROBOT_SYMBOLS } from "../../constants";
import { useNavigate, useParams } from "react-router-dom";
import GameCard, { GameCardData } from "./GameCard";
import RobotPreview from "./RobotPreview";
import { toast } from "sonner";

interface PlayerRanking {
  username: string;
  userId: string | null;
  coins: number;
  rank: number;
}

interface HistoryGame {
  gameId: number;
  name: string | null;
  dateFinished: string;
  players: PlayerRanking[];
}

interface Stats {
  totalGames: number;
  gamesWon: number;
  activeGamesCount: number;
}

const ProfilePage: React.FC = () => {
  const { user, token, logout } = useAuth();
  const navigate = useNavigate();
  const { username: routeUsername } = useParams<{ username: string }>();

  const isOwnProfile = !routeUsername || (user && user.username === routeUsername);
  const targetUsername = isOwnProfile ? user?.username : routeUsername;

  const [myGames, setMyGames] = useState<GameCardData[]>([]);
  const [history, setHistory] = useState<HistoryGame[]>([]);
  const [stats, setStats] = useState<Stats | null>(null);
  const [joinedAt, setJoinedAt] = useState<string | null>(null);
  const [profileUsername, setProfileUsername] = useState<string | null>(null);
  const [robotColor, setRobotColor] = useState("cyan");
  const [robotShape, setRobotShape] = useState("default");
  const [robotSymbol, setRobotSymbol] = useState("default");
  const [isSaving, setIsSaving] = useState(false);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    const fetchProfileData = async () => {
      try {
        const fetchStatsUrl = routeUsername
            ? `${API_BASE_URL}/get-profile-stats?username=${encodeURIComponent(routeUsername)}`
            : `${API_BASE_URL}/get-profile-stats`;

        const promises = [
          fetch(fetchStatsUrl, {
            headers: { Authorization: `Bearer ${token}` },
          }),
        ];

        if (isOwnProfile) {
            promises.push(
                fetch(`${API_BASE_URL}/list-games`, {
                    headers: { Authorization: `Bearer ${token}` },
                })
            );
        }

        const responses = await Promise.all(promises);
        const statsRes = responses[0];
        const gamesRes = isOwnProfile ? responses[1] : null;

        if (statsRes.status === 401 || (gamesRes && gamesRes.status === 401)) {
          logout();
          navigate("/login");
          return;
        }

        if (!statsRes.ok) throw new Error("Failed to fetch stats");
        if (gamesRes && !gamesRes.ok) throw new Error("Failed to fetch games");

        const statsData = await statsRes.json();
        const gamesData = gamesRes ? await gamesRes.json() : { myGames: [] };

        setMyGames(gamesData.myGames || []);
        setHistory(statsData.gameHistory || []);
        setStats(statsData.stats);
        setJoinedAt(statsData.joinedAt);
        setProfileUsername(statsData.username || targetUsername);

        // Set robot customization from profile
        if (statsData.robotColor) setRobotColor(statsData.robotColor);
        if (statsData.robotShape) setRobotShape(statsData.robotShape);
        if (statsData.robotSymbol) setRobotSymbol(statsData.robotSymbol);
      } catch (err) {
        console.error(err);
      } finally {
        setIsLoading(false);
      }
    };

    if (token) {
      fetchProfileData();
    }
  }, [token, logout, navigate, routeUsername, isOwnProfile, targetUsername]);

  const handleSaveCustomization = async () => {
    if (!isOwnProfile || !token) return;
    setIsSaving(true);
    try {
      const response = await fetch(`${API_BASE_URL}/update-profile`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          robotColor,
          robotShape,
          robotSymbol,
        }),
      });

      if (!response.ok) throw new Error("Failed to update profile");

      const data = await response.json();
      toast.success("Profile synced with command center.");
    } catch (err) {
      console.error(err);
      toast.error("Failed to sync profile.");
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#020617] text-slate-100 font-rajdhani p-4 md:p-8 flex flex-col items-center">
      <Nav />

      <div className="max-w-4xl w-full space-y-8">
        <div className="border-b border-slate-800 pb-4 flex justify-between items-end">
          <div>
            <h1 className="text-4xl font-orbitron font-black text-fuchsia-500 uppercase tracking-tighter">
              Operator Profile
            </h1>
            <p className="text-slate-400 uppercase tracking-widest text-sm">
              Central Intelligence Database
            </p>
          </div>
          <div className="bg-slate-900/80 px-4 py-2 rounded-t-lg border-t border-x border-slate-800">
            <span className="text-[10px] font-black text-cyan-400 tracking-[0.2em] uppercase">
              Status: Online
            </span>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
          {/* Avatar & Basic Info */}
          <div className="md:col-span-1 space-y-6">
            <div className="space-y-4">
              <div className="aspect-square bg-slate-900 border-2 border-slate-800 rounded-2xl flex items-center justify-center relative overflow-hidden group shadow-[0_0_30px_rgba(0,0,0,0.5)]">
                <RobotPreview
                  color={robotColor}
                  shape={robotShape}
                  symbol={robotSymbol}
                  username={profileUsername || user?.username}
                  size="full"
                  glow={true}
                  className="p-12"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-slate-950 to-transparent opacity-40 pointer-events-none" />
                <div className="absolute bottom-4 left-4 right-4 text-center">
                  <span className="text-xs font-black text-cyan-400 tracking-[0.3em] uppercase underline decoration-cyan-500/50 underline-offset-4">
                    Active Operator
                  </span>
                </div>
              </div>

              {isOwnProfile && (
                <div className="bg-slate-900/80 border border-slate-800 rounded-xl p-4 space-y-4 shadow-xl">
                  <div className="flex items-center justify-between">
                    <h3 className="text-[10px] font-black text-slate-500 uppercase tracking-widest">
                      Customization
                    </h3>
                    <button
                      onClick={handleSaveCustomization}
                      disabled={isSaving}
                      className="flex items-center gap-1.5 px-2 py-1 bg-cyan-500 hover:bg-cyan-400 disabled:bg-slate-700 text-slate-950 text-[10px] font-black uppercase rounded transition-all shadow-[0_0_10px_rgba(6,182,212,0.3)]"
                    >
                      <Save size={12} />
                      {isSaving ? "Syncing..." : "Save"}
                    </button>
                  </div>

                  <p className="text-xs text-slate-400">Saved appearance applies to new matches and arcade resets. Existing matches keep their robots.</p>
                  <div className="space-y-3">
                    {/* Color Picker */}
                    <div className="space-y-1.5">
                      <div className="flex items-center gap-1 text-[9px] font-bold text-slate-400 uppercase">
                        <Palette size={10} /> Hull Color
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {ROBOT_COLORS.map((c) => (
                          <button
                            key={c.name}
                            onClick={() => setRobotColor(c.name)}
                            className={`w-6 h-6 rounded-full border-2 transition-all ${
                              robotColor === c.name
                                ? "border-white scale-110 shadow-[0_0_8px_rgba(255,255,255,0.5)]"
                                : "border-transparent hover:scale-105"
                            }`}
                            style={{ backgroundColor: c.hex }}
                            title={c.name}
                          />
                        ))}
                      </div>
                    </div>

                    {/* Shape Picker */}
                    <div className="space-y-1.5">
                      <div className="flex items-center gap-1 text-[9px] font-bold text-slate-400 uppercase">
                        <Shapes size={10} /> Chassis Type
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {ROBOT_SHAPES.map((s) => (
                          <button
                            key={s}
                            onClick={() => setRobotShape(s)}
                            className={`px-2 py-1 rounded border text-[9px] font-bold uppercase transition-all ${
                              robotShape === s
                                ? "bg-slate-700 border-cyan-500 text-cyan-400"
                                : "bg-slate-950 border-slate-800 text-slate-500 hover:border-slate-600"
                            }`}
                          >
                            {s}
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* Symbol Picker */}
                    <div className="space-y-1.5">
                      <div className="flex items-center gap-1 text-[9px] font-bold text-slate-400 uppercase">
                        <Type size={10} /> Identification Symbol
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {ROBOT_SYMBOLS.map((s) => (
                          <button
                            key={s}
                            onClick={() => setRobotSymbol(s)}
                            className={`w-8 h-8 rounded border flex items-center justify-center font-orbitron font-black transition-all ${
                              robotSymbol === s
                                ? "bg-slate-700 border-fuchsia-500 text-fuchsia-400 scale-105"
                                : "bg-slate-950 border-slate-800 text-slate-500 hover:border-slate-600"
                            }`}
                          >
                            {s === 'default' ? (profileUsername || user?.username || '?').charAt(0).toUpperCase() : s}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </div>

            <div className="bg-slate-900/50 border border-slate-800 p-4 rounded-xl space-y-4">
              <div className="flex items-center gap-3">
                <div className="p-2 bg-slate-950 rounded text-cyan-400 border border-cyan-500/20">
                  <User size={18} />
                </div>
                <div>
                  <p className="text-[10px] text-slate-500 uppercase font-black tracking-tighter">
                    Callsign
                  </p>
                  <p className="font-bold text-slate-200">{profileUsername}</p>
                </div>
              </div>

              {isOwnProfile && (
              <div className="flex items-center gap-3">
                <div className="p-2 bg-slate-950 rounded text-fuchsia-400 border border-fuchsia-500/20">
                  <Mail size={18} />
                </div>
                <div>
                  <p className="text-[10px] text-slate-500 uppercase font-black tracking-tighter">
                    Signal Address
                  </p>
                  <p className="font-bold text-slate-200">{user?.email}</p>
                </div>
              </div>
              )}

              {joinedAt && (
                <div className="flex items-center gap-3 pt-2 border-t border-slate-800/50">
                  <div className="p-2 bg-slate-950 rounded text-slate-400 border border-slate-800">
                    <Calendar size={18} />
                  </div>
                  <div>
                    <p className="text-[10px] text-slate-500 uppercase font-black tracking-tighter">
                      Joined Date
                    </p>
                    <p className="font-bold text-slate-400 text-sm">
                      {new Date(joinedAt).toLocaleDateString()}
                    </p>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Stats & Details */}
          <div className="md:col-span-2 space-y-6">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="bg-slate-900 border border-slate-800 p-4 rounded-xl flex flex-col gap-1 relative overflow-hidden group hover:border-fuchsia-500/50 transition-colors">
                <Target className="text-fuchsia-500" size={20} />
                <span className="text-xl font-black font-orbitron text-slate-100 tracking-tighter">
                  {stats?.totalGames || 0}
                </span>
                <span className="text-[10px] text-slate-500 uppercase font-bold tracking-widest">
                  Played
                </span>
              </div>

              <div className="bg-slate-900 border border-slate-800 p-4 rounded-xl flex flex-col gap-1 relative overflow-hidden group hover:border-yellow-500/50 transition-colors">
                <Trophy className="text-yellow-500" size={20} />
                <span className="text-xl font-black font-orbitron text-slate-100 tracking-tighter">
                  {stats?.gamesWon || 0}
                </span>
                <span className="text-[10px] text-slate-500 uppercase font-bold tracking-widest">
                  Won
                </span>
              </div>

              <div className="bg-slate-900 border border-slate-800 p-4 rounded-xl flex flex-col gap-1 relative overflow-hidden group hover:border-green-500/50 transition-colors">
                <Award className="text-green-500" size={20} />
                <span className="text-xl font-black font-orbitron text-slate-100 tracking-tighter">
                  {stats?.totalGames ? Math.round((stats.gamesWon / stats.totalGames) * 100) : 0}%
                </span>
                <span className="text-[10px] text-slate-500 uppercase font-bold tracking-widest">
                  Win Rate
                </span>
              </div>
            </div>

            {/* Active Matches Section - Only visible for own profile */}
            {isOwnProfile && (
            <div className="bg-slate-900/30 border border-slate-800 rounded-xl p-6 space-y-4">
              <h3 className="text-sm font-black text-slate-400 uppercase tracking-[0.2em] flex items-center gap-2">
                <Play
                  size={14}
                  className="text-fuchsia-500"
                  fill="currentColor"
                />{" "}
                Active Mission Signals
              </h3>

              {isLoading ? (
                <div className="text-center py-4 text-slate-600 italic">
                  Scanning frequencies...
                </div>
              ) : myGames.length === 0 ? (
                <div className="text-center py-8 border border-dashed border-slate-800 rounded-lg">
                  <p className="text-slate-500 italic text-sm">
                    No active signals detected.
                  </p>
                  <button
                    onClick={() => navigate("/lobby")}
                    className="mt-2 text-cyan-400 text-xs font-bold hover:underline"
                  >
                    VISIT LOBBY
                  </button>
                </div>
              ) : (
                <div className="grid gap-3">
                  {myGames.map((game) => (
                    <GameCard
                      key={game.gameId}
                      game={game}
                      isJoined={true}
                      onAction={() => navigate(`/game/${game.gameId}`)}
                    />
                  ))}
                </div>
              )}
            </div>
            )}

            {/* Operator Preferences Section - Only visible for own profile */}
            {isOwnProfile && (
            <div className="bg-slate-900/30 border border-slate-800 rounded-xl p-6 space-y-4">
              <h3 className="text-sm font-black text-slate-400 uppercase tracking-[0.2em] flex items-center gap-2">
                <Shield
                  size={14}
                  className="text-cyan-500"
                />{" "}
                Operator Preferences
              </h3>

              <div className="flex items-center justify-between p-4 bg-slate-950/50 border border-slate-800 rounded-lg group hover:border-cyan-500/30 transition-colors">
                <div className="space-y-1">
                  <p className="text-sm font-bold text-slate-200">Always Skip Playback</p>
                  <p className="text-[10px] text-slate-500 uppercase font-black">Fast-forward through mission execution sequences</p>
                </div>
                <label className="relative inline-flex items-center cursor-pointer">
                  <input
                    type="checkbox"
                    className="sr-only peer"
                    checked={localStorage.getItem("always_skip_playback") === "true"}
                    onChange={(e) => {
                      localStorage.setItem("always_skip_playback", String(e.target.checked));
                      // Force a re-render to update UI if needed, though local state is enough for single page
                      window.dispatchEvent(new Event('storage'));
                      setStats(prev => ({...prev!})); // dummy state update to trigger render
                    }}
                  />
                  <div className="w-11 h-6 bg-slate-800 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-cyan-600"></div>
                </label>
              </div>
            </div>
            )}

            {/* Game History Section */}

            <div className="bg-slate-900/30 border border-slate-800 rounded-xl p-6 space-y-4">
              <h3 className="text-sm font-black text-slate-400 uppercase tracking-[0.2em] flex items-center gap-2">
                <History
                  size={14}
                  className="text-cyan-500"
                />{" "}
                Mission Archive
              </h3>

              {isLoading ? (
                <div className="text-center py-4 text-slate-600 italic">
                  Retrieving archives...
                </div>
              ) : history.length === 0 ? (
                <div className="text-center py-8 border border-dashed border-slate-800 rounded-lg">
                  <p className="text-slate-500 italic text-sm">
                    No archived missions found.
                  </p>
                </div>
              ) : (
                <div className="space-y-4">
                  {history.map((game) => (
                    <div
                      key={game.gameId}
                      className="w-full p-4 bg-slate-900/50 border border-slate-800 rounded-lg"
                    >
                      <div className="flex justify-between items-start mb-3">
                        <div>
                          <div className="text-sm font-bold text-slate-200 uppercase tracking-tighter">
                            {game.name || `MISSION #${game.gameId}`}
                          </div>
                          <div className="text-[10px] text-slate-500 uppercase font-bold">
                            {new Date(game.dateFinished).toLocaleDateString()} • {new Date(game.dateFinished).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                          </div>
                        </div>
                        <div className="px-2 py-1 bg-slate-950 rounded border border-slate-800 text-[10px] font-black text-slate-500 uppercase">
                          COMPLETED
                        </div>
                      </div>

                      <div className="space-y-1.5">
                        {game.players.map((p, idx) => (
                          <div key={idx} className="flex items-center justify-between text-[11px]">
                            <div className="flex items-center gap-2">
                              <span className={`w-4 h-4 rounded-full flex items-center justify-center text-[8px] font-black ${
                                p.rank === 1 ? 'bg-yellow-500 text-slate-950' :
                                p.rank === 2 ? 'bg-slate-400 text-slate-950' :
                                p.rank === 3 ? 'bg-amber-700 text-slate-950' :
                                'bg-slate-800 text-slate-400'
                              }`}>
                                {p.rank}
                              </span>
                              <span className={`font-bold ${p.userId === user?.userId ? 'text-cyan-400' : 'text-slate-400'}`}>
                                {p.username}
                              </span>
                            </div>
                            <div className="font-mono text-slate-500">
                              {p.coins} <span className="text-[8px] opacity-50">COINS</span>
                            </div>
                          </div>
                        ))}
                      </div>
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

export default ProfilePage;
