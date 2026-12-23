import React, { useState, useEffect, useRef } from "react";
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
  ChevronDown,
  ChevronUp,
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
import { getLocalPresetPattern, getLocalRobotShape, getLocalPatternStyle, syncLocalAppearanceFromDb } from "../profile/presetStorage";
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

interface Relationship {
  userId: string;
  isFriend: boolean;
  blockedByYou: boolean;
  simplified: boolean;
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
  const [relationship, setRelationship] = useState<Relationship | null>(null);
  const [activeGamesOpen, setActiveGamesOpen] = useState(false);
  const [relationshipBusy, setRelationshipBusy] = useState(false);
  const [confirmingBlock, setConfirmingBlock] = useState(false);
  const [relationshipError, setRelationshipError] = useState<string | null>(null);
  const [relationshipStatus, setRelationshipStatus] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  // A customization pick made before the profile fetch resolves
  // must not be overwritten by that fetch (latest pick wins).
  const customizationEditedRef = useRef(false);
  const handleProfileImagesChange = (next: ProfileImages) => {
    customizationEditedRef.current = true;
    setProfileImages(next);
  };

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
        setRelationship(statsData.relationship ?? null);
        const localPreset = isOwnProfile
          ? getLocalPresetPattern(statsData.username || targetUsername)
          : null;
        const localShape = isOwnProfile
          ? getLocalRobotShape(statsData.username || targetUsername)
          : null;
        // Signed in, the database is the source of truth for robot
        // appearance: DB values (including nulls) win over any
        // stale device copy, and the device copy is overwritten
        // from the DB. Only a pre-migration database (columns
        // absent) falls back to the device copy, synced up below.
        const dbAppearanceAvailable = !!statsData.profileImageColumnsAvailable;
        const localStyle = isOwnProfile && !dbAppearanceAvailable
          ? getLocalPatternStyle(statsData.username || targetUsername)
          : null;
        const serverImages: ProfileImages = {
          avatarUrl: statsData.avatarUrl ?? null,
          patternScale: statsData.patternScale ?? localStyle?.patternScale ?? null,
          patternBg: statsData.patternBg ?? localStyle?.patternBg ?? null,
          patternFg: statsData.patternFg ?? localStyle?.patternFg ?? null,
          patternPreset: dbAppearanceAvailable
            ? statsData.patternPreset ?? null
            : statsData.patternPreset ?? localPreset,
          robotShape: dbAppearanceAvailable
            ? statsData.robotShape ?? null
            : statsData.robotShape ?? localShape,
        };
        if (isOwnProfile && dbAppearanceAvailable && !customizationEditedRef.current) {
          syncLocalAppearanceFromDb(statsData.username || targetUsername, serverImages, true);
        }
        setProfileImages((prev) =>
          customizationEditedRef.current
            ? {
                ...serverImages,
                patternPreset: prev.patternPreset,
                robotShape: prev.robotShape,
                patternScale: prev.patternScale,
                patternBg: prev.patternBg,
                patternFg: prev.patternFg,
              }
            : serverImages
        );
        // No local-to-DB sync-up: a DB null is a real pick
        // (solid/default), not a missing value to resurrect a
        // stale device copy over.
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
  }, [token, logout, navigate, routeUsername, isOwnProfile, targetUsername, reloadKey]);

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

  const simplifiedProfile = !isOwnProfile && !!relationship?.simplified;
  const displayName = profileUsername || targetUsername || "Operator";

  const relationshipRequest = async (
    path: string,
    method: string,
    body: Record<string, unknown>
  ) => {
    const res = await fetch(`${API_BASE_URL}/${path}`, {
      method,
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify(body),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.message || "That did not work. Try again.");
    return data;
  };

  const handleAddFriend = async () => {
    if (!relationship) return;
    setRelationshipBusy(true);
    setRelationshipError(null);
    setRelationshipStatus(null);
    try {
      await relationshipRequest("friends", "POST", { username: displayName });
      setRelationship({ ...relationship, isFriend: true });
      track("friend_added", { source: "profile" });
      setRelationshipStatus(`${displayName} added to friends.`);
    } catch (err: any) {
      setRelationshipError(err.message || "Could not add friend.");
    } finally {
      setRelationshipBusy(false);
    }
  };

  const handleRemoveFriend = async () => {
    if (!relationship) return;
    setRelationshipBusy(true);
    setRelationshipError(null);
    setRelationshipStatus(null);
    try {
      await relationshipRequest("friends", "DELETE", { friendId: relationship.userId });
      setRelationship({ ...relationship, isFriend: false });
      track("friend_removed", { source: "profile" });
      setRelationshipStatus(`${displayName} removed from friends.`);
    } catch (err: any) {
      setRelationshipError(err.message || "Could not remove friend.");
    } finally {
      setRelationshipBusy(false);
    }
  };

  const handleBlock = async () => {
    if (!relationship) return;
    setRelationshipBusy(true);
    setRelationshipError(null);
    setRelationshipStatus(null);
    try {
      await relationshipRequest("blocks", "POST", { userId: relationship.userId });
      setRelationship({ ...relationship, isFriend: false, blockedByYou: true, simplified: true });
      setConfirmingBlock(false);
      track("user_blocked", { source: "profile" });
      setRelationshipStatus(`${displayName} blocked.`);
    } catch (err: any) {
      setRelationshipError(err.message || "Could not block this operator.");
    } finally {
      setRelationshipBusy(false);
    }
  };

  const handleUnblock = async () => {
    if (!relationship) return;
    setRelationshipBusy(true);
    setRelationshipError(null);
    setRelationshipStatus(null);
    try {
      await relationshipRequest("blocks", "DELETE", { userId: relationship.userId });
      track("user_unblocked", { source: "profile" });
      setRelationshipStatus(`You unblocked ${displayName}.`);
      // Reload so the full profile (stats, history) comes back.
      setReloadKey((k) => k + 1);
    } catch (err: any) {
      setRelationshipError(err.message || "Could not unblock this operator.");
    } finally {
      setRelationshipBusy(false);
    }
  };

  // Simple summary for the closed Active Games accordion.
  const waitingOnYou = myGames.filter((game) => {
    const you = game.players?.find((pl) => pl.isYou);
    if (game.status === "active") return !!you && !you.hasLockedMoves;
    if (game.status === "waiting") return !!you?.isHost && game.playersCount >= 2;
    return false;
  }).length;
  const activeGamesSummary = isLoading
    ? "Loading active games…"
    : myGames.length === 0
      ? "No active games"
      : `${myGames.length} active game${myGames.length === 1 ? "" : "s"}` +
        (waitingOnYou > 0 ? ` · ${waitingOnYou} waiting on you` : "");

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
          {!simplifiedProfile && (
          <div className="bg-slate-900/80 px-4 py-2 rounded-t-lg border-t border-x border-slate-800 hidden sm:block">
            <span className="text-[10px] font-black text-cyan-400 tracking-[0.2em] uppercase">
              Status: Online
            </span>
          </div>
          )}
        </div>
          </div>

        {!isOwnProfile && relationship && (
          <section
            aria-label={`Friendship and blocking for ${displayName}`}
            className="rounded-xl border border-slate-800 bg-slate-900/30 p-4 space-y-3"
          >
            {relationship.blockedByYou ? (
              <>
                <p className="text-sm text-slate-300">
                  You blocked {displayName}. You will not see each other's games or
                  full profiles. Games you are already in together stay playable.
                </p>
                <button
                  type="button"
                  onClick={handleUnblock}
                  disabled={relationshipBusy}
                  className="min-h-[44px] rounded-lg border border-cyan-500/50 bg-slate-900 px-4 py-2 text-xs font-bold uppercase tracking-widest text-cyan-300 hover:bg-slate-800 disabled:opacity-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-cyan-400"
                >
                  {relationshipBusy ? "Working…" : `Unblock ${displayName}`}
                </button>
              </>
            ) : (
              <>
                {!simplifiedProfile && (
                  <div className="flex flex-wrap items-center gap-3">
                    <p role="status" className="text-sm font-bold text-slate-200">
                      {relationship.isFriend
                        ? `${displayName} is your friend.`
                        : `${displayName} is not your friend yet.`}
                    </p>
                    {isAccountLocked(user) ? (
                      <span className="text-sm text-slate-400">
                        Friends need an unlocked account.{" "}
                        <button
                          type="button"
                          onClick={() => navigate("/unlock")}
                          className="font-bold text-cyan-400 hover:underline"
                        >
                          Unlock
                        </button>
                      </span>
                    ) : relationship.isFriend ? (
                      <button
                        type="button"
                        onClick={handleRemoveFriend}
                        disabled={relationshipBusy}
                        aria-label={`Remove friend ${displayName}`}
                        className="min-h-[44px] rounded-lg border border-rose-500/50 bg-slate-900 px-4 py-2 text-xs font-bold uppercase tracking-widest text-rose-300 hover:bg-slate-800 disabled:opacity-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-cyan-400"
                      >
                        {relationshipBusy ? "Working…" : "Remove friend"}
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={handleAddFriend}
                        disabled={relationshipBusy}
                        aria-label={`Add friend ${displayName}`}
                        className="min-h-[44px] rounded-lg bg-cyan-500 px-4 py-2 text-xs font-black uppercase tracking-widest text-slate-950 hover:bg-cyan-400 disabled:opacity-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-cyan-400"
                      >
                        {relationshipBusy ? "Working…" : "Add friend"}
                      </button>
                    )}
                  </div>
                )}
                {confirmingBlock ? (
                  <div className="space-y-3 rounded-lg border border-rose-500/40 bg-rose-500/10 p-3">
                    <p className="text-sm text-slate-200">
                      Block {displayName}? You will not see each other's games or full
                      profiles, and neither of you can invite or friend the other.
                      Games you are already in together stay playable. You can unblock
                      later from this profile.
                    </p>
                    <div className="flex flex-wrap gap-3">
                      <button
                        type="button"
                        onClick={handleBlock}
                        disabled={relationshipBusy}
                        className="min-h-[44px] rounded-lg bg-rose-600 px-4 py-2 text-xs font-black uppercase tracking-widest text-white hover:bg-rose-500 disabled:opacity-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-cyan-400"
                      >
                        {relationshipBusy ? "Blocking…" : `Block ${displayName}`}
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmingBlock(false)}
                        disabled={relationshipBusy}
                        className="min-h-[44px] rounded-lg border border-slate-700 bg-slate-900 px-4 py-2 text-xs font-bold uppercase tracking-widest text-slate-200 hover:bg-slate-800 disabled:opacity-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-cyan-400"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmingBlock(true)}
                    disabled={relationshipBusy}
                    aria-label={`Block ${displayName}`}
                    className="min-h-[44px] rounded-lg border border-slate-700 bg-slate-900 px-4 py-2 text-xs font-bold uppercase tracking-widest text-slate-300 hover:border-rose-500/50 hover:text-rose-300 disabled:opacity-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-cyan-400"
                  >
                    Block
                  </button>
                )}
              </>
            )}
            {relationshipError && (
              <p role="alert" className="text-sm font-bold text-rose-400">{relationshipError}</p>
            )}
            {relationshipStatus && (
              <p role="status" aria-live="polite" className="text-sm text-emerald-400">{relationshipStatus}</p>
            )}
          </section>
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
            {!simplifiedProfile && (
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
            )}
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
                onChange={handleProfileImagesChange}
              />
            </div>
          )}
          </div>
        </div>

        {/* Active Games below the robot image + stats row: an accordion,
            closed by default, with a simple summary until opened. */}
            {isOwnProfile && (
            <section aria-label="Active Games" className="bg-slate-900/30 border border-slate-800 rounded-xl">
              <h2>
                <button
                  type="button"
                  aria-expanded={activeGamesOpen}
                  aria-controls="active-games-panel"
                  onClick={() => {
                    const next = !activeGamesOpen;
                    setActiveGamesOpen(next);
                    track("active_games_toggled", {
                      open: next,
                      games_bucket: myGames.length === 0 ? "0" : myGames.length <= 3 ? "1-3" : "4+",
                    });
                  }}
                  className="flex w-full min-h-[44px] flex-wrap items-center gap-x-3 gap-y-1 rounded-xl p-4 text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-cyan-400"
                >
                  <span className="flex items-center gap-2 text-sm font-black uppercase tracking-[0.2em] text-slate-300">
                    <Play size={14} className="text-fuchsia-500" fill="currentColor" aria-hidden="true" />
                    Active Games
                  </span>
                  <span role="status" className="text-sm text-slate-400">
                    {activeGamesSummary}
                  </span>
                  <span className="ml-auto text-slate-400" aria-hidden="true">
                    {activeGamesOpen ? <ChevronUp size={18} /> : <ChevronDown size={18} />}
                  </span>
                </button>
              </h2>
              {activeGamesOpen && (
                <div id="active-games-panel" role="region" aria-label="Active Games list" className="space-y-4 px-4 pb-4">
                  {isLoading ? (
                    <div role="status" className="py-4 text-center italic text-slate-400">
                      Loading active games…
                    </div>
                  ) : myGames.length === 0 ? (
                    <div className="rounded-lg border border-dashed border-slate-800 py-8 text-center">
                      <p className="text-sm italic text-slate-400">No active games.</p>
                      <button
                        onClick={() => navigate("/lobby")}
                        className="mt-2 min-h-[44px] px-3 text-xs font-bold text-cyan-400 hover:underline"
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
            </section>
            )}

        {/* Past games at the bottom (hidden on simplified profiles). */}
            {!simplifiedProfile && (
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

            )}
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
