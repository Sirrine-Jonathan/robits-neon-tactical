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
  Settings as SettingsIcon,
  Palette,
} from "lucide-react";
import { API_BASE_URL } from "../../constants";
import { useNavigate, useParams } from "react-router-dom";
import GameCard, { GameCardData } from "./GameCard";
import RobotPiece from "../profile/RobotPiece";
import ProfileImageEditor, { ProfileImages } from "./ProfileImageEditor";
import { getLocalPresetPattern, getLocalRobotShape, getLocalPatternStyle } from "../profile/presetStorage";
import EmailSettings from "./EmailSettings";
import WebhookSettings from "./WebhookSettings";
import BotSpeechSettings from "./BotSpeechSettings";
import SoundSettings from "./SoundSettings";
import FriendsPanel from "./FriendsPanel";
import { AnalyticsSettings } from "./AnalyticsConsent";
import PushNotificationSettings from "./PushNotificationSettings";
import ApiTokenSettings from "./ApiTokenSettings";
import DeleteAccountSettings from "./DeleteAccountSettings";
import Modal from "./common/Modal";
import { THEMES, getStoredTheme, setTheme, type ThemeId } from "../theme";
import { hazardAnimationsEnabled, setHazardAnimationsEnabled } from "../hazardAnimations";
import { isAccountLocked } from "../services/accountUnlock";
import { UNLOCK_COPY } from "../accountUnlock";
import { track, trackOncePerPageLoad } from "../analytics";

interface PlayerRanking {
  username: string;
  userId: number | null;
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
  totalCoins?: number;
  coinsPerGame?: number;
  coinsPerTurn?: number;
  totalTurns?: number;
  turnsPlayed?: number;
  commandsQueued?: number;
  specials?: { id: string; uses: number; hits: number }[];
  activeGamesCount: number;
}

const ProfilePage: React.FC = () => {
  const { user, token, logout, setUser } = useAuth();
  const navigate = useNavigate();
  const { username: routeUsername } = useParams<{ username: string }>();
  
  const isOwnProfile = !routeUsername || (user && user.username === routeUsername);
  const targetUsername = isOwnProfile ? user?.username : routeUsername;

  useEffect(() => {
    trackOncePerPageLoad("profile-viewed", "profile_viewed", { profile_kind: isOwnProfile ? "own" : "other", authenticated: !!user });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const [myGames, setMyGames] = useState<GameCardData[]>([]);
  const [history, setHistory] = useState<HistoryGame[]>([]);
  const [stats, setStats] = useState<Stats | null>(null);
  const [joinedAt, setJoinedAt] = useState<string | null>(null);
  const [profileUsername, setProfileUsername] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [newUsername, setNewUsername] = useState("");
  const [nextUsernameChangeAt, setNextUsernameChangeAt] = useState<string | null>(null);
  const [usernameError, setUsernameError] = useState<string | null>(null);
  const [usernameSuccess, setUsernameSuccess] = useState<string | null>(null);
  const [isChangingUsername, setIsChangingUsername] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(() => new URLSearchParams(window.location.search).get('settings') === '1');
  const [theme, setThemeState] = useState<ThemeId>(() => getStoredTheme());
  const [alwaysSkip, setAlwaysSkip] = useState<boolean>(
    () => typeof localStorage !== "undefined" && localStorage.getItem("always_skip_playback") === "true"
  );
  const [hazardAnimations, setHazardAnimations] = useState<boolean>(
    () => hazardAnimationsEnabled()
  );
  const [profileImages, setProfileImages] = useState<ProfileImages>({
    avatarUrl: null, patternPreset: null, robotShape: null, patternScale: null, patternBg: null, patternFg: null,
  });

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
        setNextUsernameChangeAt(statsData.nextUsernameChangeAt || null);
        const localPreset = isOwnProfile
          ? getLocalPresetPattern(statsData.username || targetUsername)
          : null;
        const localShape = isOwnProfile
          ? getLocalRobotShape(statsData.username || targetUsername)
          : null;
        setProfileImages({
          avatarUrl: statsData.avatarUrl ?? null,
          patternScale: statsData.patternScale ?? (isOwnProfile ? getLocalPatternStyle(statsData.username || targetUsername).patternScale : null),
          patternBg: statsData.patternBg ?? (isOwnProfile ? getLocalPatternStyle(statsData.username || targetUsername).patternBg : null),
          patternFg: statsData.patternFg ?? (isOwnProfile ? getLocalPatternStyle(statsData.username || targetUsername).patternFg : null),
          // Device-local preset applies until the DB column exists;
          // once it does, a server value wins and a local-only pick
          // is synced up below.
          patternPreset: statsData.patternPreset ?? localPreset,
          robotShape: statsData.robotShape ?? localShape,
        });
        if (
          isOwnProfile && localPreset && !statsData.patternPreset &&
          statsData.profileImageColumnsAvailable
        ) {
          fetch(`${API_BASE_URL}/upload-profile-image`, {
            method: "POST",
            headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
            body: JSON.stringify({ kind: "pattern", presetId: localPreset }),
          }).catch(() => { /* re-syncs on a later visit */ });
        }
      } catch (err) {
        console.error(err);
        // Stats failing must not blank the callsign or lose the
        // device-local preset pick.
        if (isOwnProfile) {
          setProfileUsername((prev) => prev ?? targetUsername ?? null);
          const localPreset = getLocalPresetPattern(targetUsername);
          const localShape = getLocalRobotShape(targetUsername);
          setProfileImages((prev) => ({
            ...prev,
            patternPreset: localPreset ?? prev.patternPreset,
            robotShape: localShape ?? prev.robotShape,
          }));
        }
      } finally {
        setIsLoading(false);
      }
    };

    if (token) {
      fetchProfileData();
    }
  }, [token, logout, navigate, routeUsername, isOwnProfile, targetUsername]);

  const onCooldown =
    !!nextUsernameChangeAt && new Date(nextUsernameChangeAt).getTime() > Date.now();

  const handleChangeUsername = async (e: React.FormEvent) => {
    e.preventDefault();
    setUsernameError(null);
    setUsernameSuccess(null);
    setIsChangingUsername(true);
    try {
      const res = await fetch(`${API_BASE_URL}/change-username`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ username: newUsername.trim() }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (data.nextChangeAt) setNextUsernameChangeAt(data.nextChangeAt);
        throw new Error(data.message || "Failed to change username.");
      }
      setProfileUsername(data.username);
      setNextUsernameChangeAt(data.nextChangeAt || null);
      setNewUsername("");
      if (user) setUser({ ...user, username: data.username });
      setUsernameSuccess(`Your callsign is now ${data.username}.`);
    } catch (err: any) {
      setUsernameError(err.message || "Failed to change username.");
    } finally {
      setIsChangingUsername(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#020617] text-slate-100 font-rajdhani p-4 md:p-8 flex flex-col items-center">
      <Nav />

      <div className="max-w-6xl w-full space-y-8">
        <div className="border-b border-slate-800 pb-4 flex justify-between items-end">
          <div>
            <h1 className="text-4xl font-orbitron font-black text-fuchsia-500 tracking-tighter break-words">
              {profileUsername || targetUsername || "Operator Profile"}
            </h1>
            <p className="text-slate-400 uppercase tracking-widest text-sm">
              Operator Profile
            </p>
          </div>
          <div className="flex items-center gap-3">
            {isOwnProfile && (
              <button
                type="button"
                onClick={() => setSettingsOpen(true)}
                aria-haspopup="dialog"
                className="flex items-center gap-2 bg-slate-900 hover:bg-slate-800 border border-slate-700 hover:border-cyan-500/50 text-slate-200 font-bold px-4 py-2 rounded-lg uppercase tracking-widest text-xs focus-visible:outline focus-visible:outline-2 focus-visible:outline-cyan-400"
              >
                <SettingsIcon size={16} aria-hidden="true" /> Settings
              </button>
            )}
          <div className="bg-slate-900/80 px-4 py-2 rounded-t-lg border-t border-x border-slate-800 hidden sm:block">
            <span className="text-[10px] font-black text-cyan-400 tracking-[0.2em] uppercase">
              Status: Online
            </span>
          </div>
        </div>
          </div>

        {/* Active games first on your own profile. */}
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

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          <div className="md:col-span-1 space-y-6">
            <div className="aspect-square max-h-72 w-full bg-slate-900 border-2 border-slate-800 rounded-2xl flex items-center justify-center relative overflow-hidden group shadow-[0_0_30px_rgba(0,0,0,0.5)]">
              <RobotPiece
                source={profileImages}
                className="h-3/4 w-3/4"
                testId="active-operator-robot"
              />
              {profileImages.avatarUrl && (
                <img
                  src={profileImages.avatarUrl}
                  alt={`${profileUsername || targetUsername || "Operator"}'s profile image`}
                  className="absolute right-3 top-3 h-16 w-16 rounded-full border-2 border-slate-700 object-cover"
                />
              )}
              <div className="absolute inset-0 bg-gradient-to-t from-slate-950 to-transparent opacity-60" />
              <div className="absolute bottom-4 left-4 right-4 text-center">
                <span className="text-xs font-black text-cyan-400 tracking-[0.3em] uppercase underline decoration-cyan-500/50 underline-offset-4">
                  Active Operator
                </span>
              </div>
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
            {isOwnProfile && !isAccountLocked(user) && <FriendsPanel />}
          </div>

          <div className="md:col-span-2 space-y-6">
            <div className="rounded-xl border border-slate-800 bg-slate-900 p-3">
<div className="grid grid-cols-3 sm:grid-cols-5 gap-2">
<div className="rounded-lg bg-slate-950/60 px-2 py-1.5 text-center"><div className="text-base font-black text-slate-100">{stats?.totalGames || 0}</div><div className="text-[9px] uppercase tracking-widest text-slate-500 font-bold">Played</div></div>
<div className="rounded-lg bg-slate-950/60 px-2 py-1.5 text-center"><div className="text-base font-black text-slate-100">{stats?.gamesWon || 0}</div><div className="text-[9px] uppercase tracking-widest text-slate-500 font-bold">Won</div></div>
<div className="rounded-lg bg-slate-950/60 px-2 py-1.5 text-center"><div className="text-base font-black text-slate-100">{`${stats?.totalGames ? Math.round((stats.gamesWon / stats.totalGames) * 100) : 0}%`}</div><div className="text-[9px] uppercase tracking-widest text-slate-500 font-bold">Win Rate</div></div>
<div className="rounded-lg bg-slate-950/60 px-2 py-1.5 text-center"><div className="text-base font-black text-slate-100">{stats?.totalCoins || 0}</div><div className="text-[9px] uppercase tracking-widest text-slate-500 font-bold">Coins</div></div>
<div className="rounded-lg bg-slate-950/60 px-2 py-1.5 text-center"><div className="text-base font-black text-slate-100">{stats?.coinsPerGame ?? 0}</div><div className="text-[9px] uppercase tracking-widest text-slate-500 font-bold">Coins/game</div></div>
<div className="rounded-lg bg-slate-950/60 px-2 py-1.5 text-center"><div className="text-base font-black text-slate-100">{stats?.coinsPerTurn ?? 0}</div><div className="text-[9px] uppercase tracking-widest text-slate-500 font-bold">Coins/turn</div></div>
<div className="rounded-lg bg-slate-950/60 px-2 py-1.5 text-center"><div className="text-base font-black text-slate-100">{stats?.totalTurns || 0}</div><div className="text-[9px] uppercase tracking-widest text-slate-500 font-bold">Turns</div></div>
<div className="rounded-lg bg-slate-950/60 px-2 py-1.5 text-center"><div className="text-base font-black text-slate-100">{stats?.turnsPlayed || 0}</div><div className="text-[9px] uppercase tracking-widest text-slate-500 font-bold">Turns played</div></div>
<div className="rounded-lg bg-slate-950/60 px-2 py-1.5 text-center"><div className="text-base font-black text-slate-100">{stats?.commandsQueued || 0}</div><div className="text-[9px] uppercase tracking-widest text-slate-500 font-bold">Commands</div></div>
</div>
{stats?.specials && (
  <div className="mt-2 overflow-x-auto">
    <table className="w-full text-left text-[11px]">
      <thead><tr className="text-slate-500 uppercase tracking-widest"><th className="py-1 pr-2">Special</th><th className="py-1 pr-2">Uses</th><th className="py-1">Hits</th></tr></thead>
      <tbody>{stats.specials.map((sp) => (<tr key={sp.id} className="border-t border-slate-800"><td className="py-1 pr-2 font-bold capitalize">{sp.id.toLowerCase()}</td><td className="py-1 pr-2">{sp.uses}</td><td className="py-1">{sp.hits}</td></tr>))}</tbody>
    </table>
  </div>
)}
</div>
          {isOwnProfile && isAccountLocked(user) && (
            <div className="md:col-span-2 rounded-xl border border-fuchsia-500/40 bg-fuchsia-500/10 p-6 space-y-3">
              <h3 className="font-orbitron font-black text-fuchsia-300 uppercase tracking-wide">{UNLOCK_COPY.headline}</h3>
              <p className="text-slate-200">{UNLOCK_COPY.body}</p>
              <button onClick={() => navigate("/unlock")} className="bg-fuchsia-500 hover:bg-fuchsia-400 text-slate-950 font-orbitron font-black py-3 px-6 rounded-sm">
                UNLOCK OR REDEEM INVITE
              </button>
            </div>
          )}
          {isOwnProfile && !isAccountLocked(user) && (
            <div className="md:col-span-2">
              <ProfileImageEditor
                token={token}
                username={profileUsername || targetUsername || "Operator"}
                images={profileImages}
                onChange={setProfileImages}
              />
            </div>
          )}
          </div>
        </div>

        {/* Past games at the bottom. */}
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
                        <div className="flex flex-col items-end gap-1">
                          <div className="px-2 py-1 bg-slate-950 rounded border border-slate-800 text-[10px] font-black text-slate-500 uppercase">
                            COMPLETED
                          </div>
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
                              <span className={`font-bold ${String(p.userId) === String(user?.userId ?? '') ? 'text-cyan-400' : 'text-slate-400'}`}>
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

        {isOwnProfile && (
          <Modal
            isOpen={settingsOpen}
            onClose={() => setSettingsOpen(false)}
            title={<span className="text-lg font-orbitron font-black text-cyan-400 uppercase tracking-widest">Settings</span>}
            className="max-w-2xl max-h-[90vh]"
          >
            <div className="p-4 md:p-6 space-y-6 overflow-y-auto max-h-[calc(90vh-4rem)]">
              <section aria-labelledby="theme-settings-heading" className="space-y-3">
                <h2 id="theme-settings-heading" className="text-sm font-black text-slate-300 uppercase tracking-widest flex items-center gap-2">
                  <Palette size={14} className="text-cyan-500" aria-hidden="true" /> Theme
                </h2>
                <fieldset>
                  <legend className="sr-only">Color theme</legend>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3" role="radiogroup" aria-label="Color theme">
                    {THEMES.map((option) => (
                      <label
                        key={option.id}
                        className={`flex items-start gap-3 p-4 min-h-[44px] bg-slate-950/50 border rounded-lg cursor-pointer transition-colors ${
                          theme === option.id
                            ? "border-cyan-400 ring-1 ring-cyan-400"
                            : "border-slate-800 hover:border-slate-600"
                        }`}
                      >
                        <input
                          type="radio"
                          name="robits-theme"
                          value={option.id}
                          checked={theme === option.id}
                          onChange={() => {
                            track("settings_changed", { setting: "theme", theme: option.id, theme_mode: option.mode, surface: "profile_settings" });
                            setThemeState(option.id);
                            setTheme(option.id);
                          }}
                          className="mt-1 shrink-0 accent-cyan-500"
                        />
                        <span className="space-y-1 min-w-0">
                          <span className="flex items-center gap-2">
                            <span className="text-sm font-bold text-slate-200">{option.name}</span>
                            <span className="text-[10px] font-black uppercase tracking-widest text-slate-400">
                              {option.mode}
                            </span>
                          </span>
                          <span className="flex gap-1" aria-hidden="true">
                            {option.swatches.map((swatch) => (
                              <span
                                key={swatch}
                                className="h-4 w-4 rounded-sm border border-slate-700"
                                style={{ backgroundColor: swatch }}
                              />
                            ))}
                          </span>
                          <span className="block text-xs text-slate-400">{option.description}</span>
                        </span>
                      </label>
                    ))}
                  </div>
                </fieldset>
                <p className="text-xs text-slate-400">
                  Palettes only: layout stays the same. Saved on this device.
                </p>
              </section>
              <section aria-labelledby="playback-settings-heading" className="space-y-3">
                <h2 id="playback-settings-heading" className="text-sm font-black text-slate-300 uppercase tracking-widest flex items-center gap-2">
                  <Shield size={14} className="text-cyan-500" aria-hidden="true" /> Playback
                </h2>
                <div className="flex items-center justify-between gap-4 p-4 bg-slate-950/50 border border-slate-800 rounded-lg">
                  <div className="space-y-1">
                    <p className="text-sm font-bold text-slate-200">Always Skip Playback</p>
                    <p className="text-xs text-slate-400">Fast-forward through mission execution sequences on this device.</p>
                  </div>
                  <label className="relative inline-flex items-center cursor-pointer shrink-0">
                    <input
                      type="checkbox"
                      aria-label="Always skip playback"
                      className="sr-only peer"
                      checked={alwaysSkip}
                      onChange={(e) => {
                        track("settings_changed", { setting: "auto_skip_playback", enabled: e.target.checked, surface: "profile_settings" });
                        setAlwaysSkip(e.target.checked);
                        localStorage.setItem("always_skip_playback", String(e.target.checked));
                        window.dispatchEvent(new Event("storage"));
                      }}
                    />
                    <span className="w-11 h-6 bg-slate-800 peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-cyan-400 rounded-full peer peer-checked:after:translate-x-full after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-cyan-600"></span>
                  </label>
                </div>
              </section>
              <section aria-labelledby="motion-settings-heading" className="space-y-3">
                <h2 id="motion-settings-heading" className="text-sm font-black text-slate-300 uppercase tracking-widest flex items-center gap-2">
                  <Shield size={14} className="text-cyan-500" aria-hidden="true" /> Motion
                </h2>
                <div className="flex items-center justify-between gap-4 p-4 bg-slate-950/50 border border-slate-800 rounded-lg">
                  <div className="space-y-1">
                    <p className="text-sm font-bold text-slate-200">Hazard Animations</p>
                    <p className="text-xs text-slate-400">Animate hazards, coins, and coin spawners on the board. Turn off for a still board; saved on this device. Your system reduced-motion setting is always respected.</p>
                  </div>
                  <label className="relative inline-flex items-center cursor-pointer shrink-0">
                    <input
                      type="checkbox"
                      aria-label="Hazard animations"
                      className="sr-only peer"
                      checked={hazardAnimations}
                      onChange={(e) => {
                        track("settings_changed", { setting: "hazard_animations", enabled: e.target.checked, surface: "profile_settings" });
                        setHazardAnimations(e.target.checked);
                        setHazardAnimationsEnabled(e.target.checked);
                      }}
                    />
                    <span className="w-11 h-6 bg-slate-800 peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-cyan-400 rounded-full peer peer-checked:after:translate-x-full after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-cyan-600"></span>
                  </label>
                </div>
              </section>
              <SoundSettings />
              <PushNotificationSettings token={token} />
              <BotSpeechSettings />
              <AnalyticsSettings />
              <WebhookSettings token={token} />
              <ApiTokenSettings token={token} />
              <EmailSettings token={token} fallbackEmail={user?.email} />
              {user && (
                <DeleteAccountSettings
                  token={token}
                  username={user.username}
                  onDeleted={() => {
                    logout();
                    navigate("/");
                  }}
                />
              )}
              <form
                onSubmit={handleChangeUsername}
                className="bg-slate-900/50 border border-slate-800 p-4 rounded-xl space-y-3"
                aria-label="Change username"
              >
                <h2 className="text-sm font-black text-slate-300 uppercase tracking-widest">
                  Change Callsign
                </h2>
                <div>
                  <label htmlFor="new-username" className="block text-xs font-bold text-slate-400 uppercase tracking-wider">
                    New username
                  </label>
                  <input
                    id="new-username"
                    type="text"
                    autoComplete="username"
                    value={newUsername}
                    onChange={(e) => setNewUsername(e.target.value)}
                    disabled={onCooldown || isChangingUsername}
                    aria-describedby={usernameError ? "username-error" : "username-hint"}
                    aria-invalid={!!usernameError}
                    className="mt-1 block w-full p-2 border border-slate-700 rounded-md bg-slate-800 text-slate-100 disabled:opacity-50"
                    placeholder={profileUsername || ""}
                  />
                  <p id="username-hint" className="mt-1 text-xs text-slate-400">
                    3-24 characters: letters, numbers, underscores, hyphens, and single spaces between words. You can change your username once every 10 days.
                  </p>
                </div>
                {onCooldown && (
                  <p className="text-xs text-amber-300">
                    Next change available{" "}
                    {new Date(nextUsernameChangeAt!).toLocaleDateString(undefined, {
                      year: "numeric", month: "long", day: "numeric",
                    })}
                    .
                  </p>
                )}
                {usernameError && (
                  <p id="username-error" role="alert" className="text-sm text-red-400">
                    {usernameError}
                  </p>
                )}
                {usernameSuccess && (
                  <p role="status" aria-live="polite" className="text-sm text-emerald-400">
                    {usernameSuccess}
                  </p>
                )}
                <button
                  type="submit"
                  disabled={onCooldown || isChangingUsername || newUsername.trim().length === 0}
                  className="w-full bg-cyan-500 hover:bg-cyan-400 disabled:opacity-50 text-slate-950 font-orbitron font-bold py-2 rounded uppercase tracking-widest text-xs"
                >
                  {isChangingUsername ? "Changing..." : "Change Username"}
                </button>
              </form>
            </div>
          </Modal>
        )}

      </div>
    </div>
  );
};

export default ProfilePage;
