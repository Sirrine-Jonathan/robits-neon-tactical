import React from "react";
import { Cpu, Target, Grid, Info, ShieldAlert, Play, RotateCcw } from "lucide-react";
import Nav from "./Nav";
import { useNavigate } from "react-router-dom";
import FeedbackButton from "./FeedbackButton";
import PWAInstallCard from "./PWAInstallCard";
import { useAuth } from "../contexts/AuthContext";
import { HAZARD_OPTIONS } from "./CreateGameModal";
import { HazardPicker } from "./HazardPicker";
import { CardType, SpecialMove } from "../types";
import { normalizeSpecialMoves } from "../game/specials";
import { CardHandPicker } from "./CardHandPicker";
import { GAME_DEFAULTS, MAX_COINS_TO_WIN } from "../game/defaults";
import { normalizeEnabledCards } from "../game/cards";
import GameCard, { GameCardData } from "./GameCard";
import { tutorialDone, tutorialUrl } from "./TutorialOverlay";
import { accountUnlockGateEnabled, isAccountLocked } from "../services/accountUnlock";
import { INVITE_ONLY_UNLOCK_COPY, UNLOCK_COPY, shouldShowPaidUnlockCopy } from "../accountUnlock";
import { useRolloutFeature } from "../services/rollout";
import { bucketCount, track, trackOncePerPageLoad } from "../analytics";

import { API_BASE_URL, COINS_TO_WIN, GRID_SIZE } from "../game/utils";

interface ArcadeStatus {
    exists: boolean;
    gameId?: number;
    turn?: number;
    botCount?: number;
    botStats?: { name: string; coins: number }[];
}

// --- MainMenu UI Component ---
export const MainMenuUI: React.FC<{
  isAuthenticated: boolean;
}> = ({ isAuthenticated }) => {
  const navigate = useNavigate();
  const { user, token } = useAuth();
  const [botCount, setBotCount] = React.useState(3);
  const [gridSize, setGridSize] = React.useState(GRID_SIZE);
  const [coinsToWin, setCoinsToWin] = React.useState(COINS_TO_WIN);
  const [enabledHazards, setEnabledHazards] = React.useState(HAZARD_OPTIONS.map(({ id }) => id));
  const [showHazards, setShowHazards] = React.useState(true);
  const specialMoves = normalizeSpecialMoves(undefined);
  const [cardHandSize, setCardHandSize] = React.useState<number>(GAME_DEFAULTS.cardHandSize);
  const [enabledCards, setEnabledCards] = React.useState<CardType[]>(normalizeEnabledCards(GAME_DEFAULTS.enabledCards));
  const [arcadeStatus, setArcadeStatus] = React.useState<ArcadeStatus | null>(null);
  const [isStartingNew, setIsStartingNew] = React.useState(false);
  const [myGames, setMyGames] = React.useState<GameCardData[]>([]);
  const multiplayerOpen = useRolloutFeature("multiplayer");
  const paidUnlockOpen = useRolloutFeature("paidUnlock");
  const showPaidUnlockCopy = shouldShowPaidUnlockCopy({
    gateEnabled: accountUnlockGateEnabled(),
    paidUnlockOpen,
  });
  React.useEffect(() => {
    if (!isAuthenticated || !token || isAccountLocked(user)) return;
    fetch(`${API_BASE_URL}/list-games`, { headers: { Authorization: "Bearer " + token }, cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => { if (d) setMyGames(d.myGames || []); })
      .catch(() => {});
  }, [isAuthenticated, token]);
  // Dashboard order: actionable in-progress multiplayer (your move,
  // not locked) first by soonest deadline, then other in-progress,
  // then locked/waiting (greyed) by soonest deadline. Arcade is
  // separate below this list.
  const sortedGames = [...myGames].sort((a, b) => {
    const rank = (g: GameCardData) => {
      const you = g.players?.find((pl) => pl.isYou);
      if (g.status === "active" && you && !you.hasLockedMoves) return 0;
      if (g.status === "active") return 1;
      return 2;
    };
    const deadline = (g: GameCardData) => g.turnDeadlineAt ? new Date(g.turnDeadlineAt).getTime() : Number.POSITIVE_INFINITY;
    return rank(a) - rank(b) || deadline(a) - deadline(b);
  });
  const isGreyed = (g: GameCardData) => {
    const you = g.players?.find((pl) => pl.isYou);
    return g.status !== "active" || !!you?.hasLockedMoves;
  };

  const fetchArcadeStatus = async () => {
    const storageKey = isAuthenticated && user?.userId ? `arcade_state_${user.userId}` : "guest_arcade_state";
    const saved = localStorage.getItem(storageKey);
    if (saved) {
      try {
        const state = JSON.parse(saved);
        setArcadeStatus({
          exists: true,
          turn: state.turnCount,
          botCount: state.enemies.length,
          botStats: state.enemies.map((e: any) => ({ name: e.name, coins: e.coins }))
        });
        return;
      } catch (e) {
        localStorage.removeItem(storageKey);
      }
    }

    if (isAuthenticated && user?.userId && token) {
      try {
        const response = await fetch(`${API_BASE_URL}/get-singleplayer-game?checkOnly=true`, {
          headers: { Authorization: "Bearer " + token },
        });
        if (response.ok) {
          setArcadeStatus(await response.json());
          return;
        }
      } catch (e) {
        // Keep the local campaign available if the legacy lookup fails.
      }
    }
    setArcadeStatus({ exists: false });
  };

  React.useEffect(() => {
    fetchArcadeStatus();
  }, [isAuthenticated, user?.userId, token]);
  React.useEffect(() => {
    if (!isAuthenticated) return;
    const actionable = myGames.filter((g) => g.status === "active" && g.players?.some((pl) => pl.isYou && !pl.hasLockedMoves)).length;
    trackOncePerPageLoad("dashboard", "dashboard_viewed", {
      authenticated: true, my_games_bucket: bucketCount(myGames.length),
      actionable_games_bucket: bucketCount(actionable),
      has_actionable_game: actionable > 0,
    });
  }, [isAuthenticated, myGames.length]);
  const accountPitch = (compact: boolean) => (
    <section
      aria-labelledby="account-pitch-heading"
      className={`w-full ${compact ? "max-w-lg" : "max-w-3xl"} rounded-2xl border border-fuchsia-500/40 bg-fuchsia-500/10 p-6 text-center space-y-3`}
    >
      <h2 id="account-pitch-heading" className="text-2xl font-orbitron font-black text-fuchsia-300 uppercase tracking-wide">
        Create an account
      </h2>
      <p className="text-slate-200">
        {showPaidUnlockCopy
          ? UNLOCK_COPY.body
          : accountUnlockGateEnabled()
          ? INVITE_ONLY_UNLOCK_COPY.body
          : "An account unlocks multiplayer games against other operators, friends and play-again games, your profile, and customization: your own robot pattern and ship shape that follow you into every game."}
      </p>
      <div className="flex flex-col sm:flex-row justify-center gap-3 pt-1">
        <button
          onClick={() => { track("cta_clicked", { cta: "register", surface: "landing", authenticated: isAuthenticated }); navigate("/register"); }}
          className="bg-fuchsia-500 hover:bg-fuchsia-400 text-slate-950 font-orbitron font-black py-3 px-8 rounded-sm transition-all hover:scale-105 active:scale-95"
        >
          CREATE ACCOUNT
        </button>
        <button
          onClick={() => { track("cta_clicked", { cta: "login", surface: "landing", authenticated: isAuthenticated }); navigate("/login"); }}
          className="border border-slate-600 hover:border-cyan-400 text-slate-200 hover:text-cyan-300 font-orbitron font-bold py-3 px-8 rounded-sm transition-colors"
        >
          LOG IN
        </button>
      </div>
    </section>
  );

  const hero = (
    <>
      {/* Hero Section */}
      <div className="text-center mb-12">
        <h1 className="text-7xl md:text-8xl font-orbitron font-black text-transparent bg-clip-text bg-gradient-to-r from-cyan-400 to-fuchsia-500 tracking-tighter drop-shadow-lg mb-4">
          ROBITS
        </h1>
        <p className="text-xl text-cyan-300 font-medium tracking-widest uppercase">
          Tactical Programming Combat
        </p>
      </div>

    </>
  );

  const callToAction = (
    <>
      {/* Call to Action */}
      <div className="flex flex-col items-center gap-4 bg-slate-900/30 p-6 rounded-2xl border border-slate-800/50 backdrop-blur-sm w-full max-w-lg mb-12">
        {arcadeStatus?.exists && !isStartingNew ? (
          <div className="w-full space-y-4">
             <div className="flex flex-col items-center gap-2 mb-4">
                <div className="flex items-center gap-2 text-cyan-400">
                    <Cpu size={20} className="animate-pulse" />
                    <span className="text-sm font-black uppercase tracking-widest">Active Arcade Session Detected</span>
                </div>
                <div className="flex gap-4 text-[10px] text-slate-500 uppercase font-bold">
                    <span>Turn {arcadeStatus.turn}</span>
                    <span>{arcadeStatus.botCount} Opponents</span>
                </div>
                <div className="flex flex-wrap justify-center gap-2 mt-2">
                    {arcadeStatus.botStats?.map((bot, i) => (
                        <div key={i} className="bg-slate-950/50 px-2 py-1 rounded border border-slate-800 text-[9px] flex items-center gap-1.5">
                            <span className="text-slate-400">{bot.name}</span>
                            <span className="text-yellow-500 font-bold">{bot.coins}C</span>
                        </div>
                    ))}
                </div>
             </div>

             <div className="flex flex-col gap-3">
                <button
                    onClick={() => { track("cta_clicked", { cta: "arcade_continue", surface: "landing", authenticated: isAuthenticated }); navigate("/arcade"); }}
                    className="w-full bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-orbitron font-black py-4 px-12 rounded-sm transition-all duration-300 transform hover:scale-105 active:scale-95 neon-glow-cyan"
                >
                    CONTINUE YOUR ARCADE GAME
                </button>
                <button
                    onClick={() => setIsStartingNew(true)}
                    className="w-full border border-rose-500/50 bg-rose-500/10 hover:bg-rose-500/20 text-white hover:text-rose-300 py-3 rounded font-orbitron text-xs font-bold tracking-widest transition-colors"
                >
                    START NEW CAMPAIGN · OVERWRITES PROGRESS
                </button>
             </div>
          </div>
        ) : (
          <div className="w-full flex flex-col items-center gap-4">
            {isStartingNew && (
                <div className="bg-rose-500/10 border border-rose-500/20 p-3 rounded text-center mb-2">
                    <p className="text-[10px] text-rose-400 font-bold uppercase tracking-wider">Warning: This will terminate your current session</p>
                </div>
            )}
            <div className="flex flex-col items-center gap-2 mb-2">
                <span className="text-[10px] font-black text-cyan-500 uppercase tracking-[0.3em]">Combatant Density</span>
                <div className="flex items-center gap-2 bg-slate-950 p-1 rounded-lg border border-slate-800">
                    {[1, 3, 5, 9].map(n => (
                        <button
                            key={n}
                            onClick={() => setBotCount(n)}
                            className={`px-4 py-1.5 rounded font-orbitron font-black text-sm transition-all ${
                                botCount === n 
                                ? "bg-cyan-500 text-slate-950 shadow-[0_0_15px_rgba(6,182,212,0.4)]" 
                                : "text-slate-500 hover:text-slate-300"
                            }`}
                        >
                            {n}
                        </button>
                    ))}
                    <div className="w-px h-4 bg-slate-800 mx-1" />
                    <input 
                        type="number"
                        aria-label="Number of AI opponents"
                        min="1" 
                        max="9" 
                        value={botCount}
                        onChange={(e) => setBotCount(Math.min(9, Math.max(1, parseInt(e.target.value) || 1)))}
                        className="w-12 bg-transparent text-center font-orbitron font-black text-sm text-cyan-400 focus:outline-none"
                    />
                </div>
                <p className="text-[9px] text-slate-600 uppercase font-bold tracking-widest mt-1">Select number of AI opponents</p>
            </div>

            <div className="w-full space-y-4">
                <label className="block space-y-2">
                    <span className="flex justify-between text-[10px] font-black text-cyan-500 uppercase tracking-[0.3em]">
                        <span className="flex items-center gap-2"><Grid size={14} /> Arena Scale</span>
                        <span className="font-mono">{gridSize}x{gridSize}</span>
                    </span>
                    <input
                        aria-label="Arcade board size"
                        type="range"
                        min="4"
                        max="20"
                        step="2"
                        value={gridSize}
                        onChange={(e) => setGridSize(parseInt(e.target.value))}
                        className="w-full h-1.5 bg-slate-800 rounded-lg appearance-none cursor-pointer accent-cyan-500 touch-pan-y"
                    />
                </label>
                <label className="block space-y-2">
                    <span className="flex justify-between text-[10px] font-black text-cyan-500 uppercase tracking-[0.3em]">
                        <span className="flex items-center gap-2"><Target size={14} /> Objective Target</span>
                        <span className="font-mono">{coinsToWin} Coins</span>
                    </span>
                    <input
                        aria-label="Coins required to win"
                        type="range"
                        min="1"
                        max={MAX_COINS_TO_WIN}
                        value={coinsToWin}
                        onChange={(e) => setCoinsToWin(parseInt(e.target.value))}
                        className="w-full h-1.5 bg-slate-800 rounded-lg appearance-none cursor-pointer accent-cyan-500 touch-pan-y"
                    />
                </label>
            </div>


            <div className="w-full text-left">
                <p className="text-[10px] text-slate-400">Constant moves: Left, Forward, Right, Stay, Laser. Backward, Shoot, Shield, Blast, and Mine are cards; toggle them in the card setup below.</p>
            </div>

            <div className="w-full text-left">
                <CardHandPicker value={cardHandSize} onChange={setCardHandSize} enabledCards={enabledCards} onEnabledCardsChange={setEnabledCards} />
            </div>

            <div className="w-full">
                <button
                    type="button"
                    aria-expanded={showHazards}
                    onClick={() => setShowHazards(!showHazards)}
                    className="w-full flex justify-between items-center text-[10px] font-black text-slate-400 uppercase tracking-widest hover:text-cyan-400 transition-colors"
                >
                    <span className="flex items-center gap-2"><ShieldAlert size={14} /> Hazard Protocols</span>
                    <span className="text-cyan-500">{enabledHazards.filter((h) => h !== "COIN_SPAWNER").length} Active</span>
                </button>
                {showHazards && (
                    <div className="mt-3">
                        <HazardPicker value={enabledHazards} onChange={setEnabledHazards} />
                    </div>
                )}
            </div>

            <button
              onClick={async () => {
                const params = new URLSearchParams({
                  botCount: String(botCount),
                  gridSize: String(gridSize),
                  coinsToWin: String(coinsToWin),
                  turnSequencing: "INTERLEAVED",
                  enabledHazards: enabledHazards.join(","),
                  specialMoves: specialMoves.join(","),
                  cardHandSize: String(cardHandSize),
                  enabledCards: enabledCards.join(","),
                });
                params.set("forceNew", "true"); // explicit start: chosen settings win over any saved arcade state
                track("cta_clicked", { cta: "arcade_start", surface: "landing", authenticated: isAuthenticated, bot_count: botCount, grid_size: gridSize, coins_to_win: coinsToWin, hazards_count: enabledHazards.length, specials_count: specialMoves.length, card_hand_size: cardHandSize });
                navigate(`/arcade?${params.toString()}`);
              }}
              className="w-full bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-orbitron font-black py-4 px-12 rounded-sm transition-all duration-300 transform hover:scale-105 active:scale-95 neon-glow-cyan"
            >
              INITIALIZE ARCADE MODE
            </button>
            {isStartingNew && (
                <button
                    onClick={() => setIsStartingNew(false)}
                    className="text-sm text-white underline underline-offset-4 hover:text-cyan-300 uppercase font-bold tracking-widest transition-colors"
                >
                    Back to current session
                </button>
            )}
          </div>
        )}

        {!isAuthenticated && arcadeStatus?.exists && accountPitch(true)}

        <div className="flex flex-col md:flex-row items-center gap-6 md:gap-8 mt-4">
            <a
            href="/about"
            className="flex items-center gap-2 text-slate-500 hover:text-cyan-400 transition-colors uppercase text-xs font-black tracking-widest group"
            >
            <Info size={14} className="group-hover:animate-pulse" />
            Access Tactical Manual
            </a>
            <FeedbackButton variant="footer" />
            {user?.username === "Enirrisky" && (
              <button
                onClick={() => navigate("/admin")}
                className="flex items-center gap-2 text-red-500 hover:text-red-400 transition-colors uppercase text-xs font-black tracking-widest group"
              >
                <ShieldAlert size={14} className="group-hover:animate-pulse" />
                Admin Command
              </button>
            )}
        </div>
      </div>
    </>
  );

  const learnLink = (
    <p className="text-center">
      <a
        href="/about"
        className="text-cyan-400 hover:text-cyan-300 underline underline-offset-4 font-bold uppercase tracking-widest text-sm"
      >
        Learn about the game / How to play
      </a>
    </p>
  );

  const doneTutorial = tutorialDone();
  const tutorialLink = (
    <p className="text-center mb-8">
      <a
        href={tutorialUrl()}
        onClick={() => track("cta_clicked", { cta: "tutorial", surface: "landing", authenticated: isAuthenticated, tutorial_done: doneTutorial })}
        className={doneTutorial
          ? "inline-flex min-h-12 items-center gap-2 rounded-lg border-2 border-cyan-400 bg-cyan-400/10 px-6 py-3 font-orbitron font-black uppercase tracking-widest text-cyan-300 shadow-[0_0_18px_rgba(34,211,238,0.25)] transition hover:bg-cyan-400/20 hover:text-cyan-200 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-300"
          : "inline-flex min-h-12 items-center gap-2 rounded-lg border-2 border-fuchsia-300 bg-fuchsia-500 px-6 py-3 font-orbitron font-black uppercase tracking-widest text-slate-950 shadow-[0_0_22px_rgba(217,70,239,0.45)] transition hover:bg-fuchsia-400 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-fuchsia-300"}
      >
        {doneTutorial ? <RotateCcw size={18} aria-hidden="true" /> : <Play size={18} aria-hidden="true" />}
        {doneTutorial ? "Replay tutorial" : "Start tutorial: learn in one game"}
      </a>
    </p>
  );
  const locked = isAccountLocked(user);
  const dashboardCards: { label: string; desc: string; href: string }[] = [
    { label: "Profile", desc: "Stats, robot, pattern", href: "/profile" },
    { label: "Settings", desc: "Email, theme, push, tokens", href: "/profile?settings=1" },
    { label: "Tutorial", desc: doneTutorial ? "Replay the guided game" : "Guided game vs one bot, win in two turns", href: tutorialUrl() },
    { label: "How to play", desc: "Instructions and Intel", href: "/about" },
    { label: "Create game", desc: !multiplayerOpen ? "Invite-only during arcade beta" : locked ? "Locked: unlock multiplayer" : "Start a multiplayer game", href: !multiplayerOpen ? "/" : locked ? "/unlock" : "/lobby" },
    { label: "Friends", desc: !multiplayerOpen ? "Invite-only during arcade beta" : locked ? "Locked: unlock friends" : "Friends and invites", href: !multiplayerOpen ? "/" : locked ? "/unlock" : "/lobby" },
    { label: "Developers", desc: "API, WebMCP, tokens", href: "/developers" },
    { label: "Arcade", desc: "Play against bots", href: "/arcade" },
  ];
  const dashboard = (
    <div className="w-full space-y-8">
      {(locked && (multiplayerOpen || paidUnlockOpen)) && (
        <section aria-label="Account locked" className="rounded-2xl border border-fuchsia-500/40 bg-fuchsia-500/10 p-6 text-center space-y-3">
          <h2 className="text-2xl font-orbitron font-black text-fuchsia-300 uppercase tracking-wide">{showPaidUnlockCopy ? UNLOCK_COPY.headline : INVITE_ONLY_UNLOCK_COPY.headline}</h2>
          <p className="text-slate-200">{showPaidUnlockCopy ? UNLOCK_COPY.body : INVITE_ONLY_UNLOCK_COPY.body}</p>
          <button onClick={() => { track("cta_clicked", { cta: "unlock", surface: "dashboard", authenticated: true }); navigate("/unlock"); }} className="bg-fuchsia-500 hover:bg-fuchsia-400 text-slate-950 font-orbitron font-black py-3 px-8 rounded-sm">
            UNLOCK OR REDEEM INVITE
          </button>
        </section>
      )}
      {sortedGames.length > 0 && (
        <section aria-label="Your multiplayer games" className="space-y-3">
          <h2 className="text-xl font-bold text-fuchsia-400 uppercase tracking-wide">Your games</h2>
          <div className="grid gap-3 sm:grid-cols-2">
            {sortedGames.map((game) => (
              <div key={game.gameId} className={`h-full ${isGreyed(game) ? "saturate-50" : ""}`}>
                <GameCard game={game} isJoined onAction={() => navigate(`/game/${game.gameId}`)} />
              </div>
            ))}
          </div>
        </section>
      )}
      <section aria-label="Arcade" className="flex justify-center">{callToAction}</section>
      <nav aria-label="Dashboard" className="grid grid-cols-2 gap-3 pb-8 md:grid-cols-4">
        {dashboardCards.map((c) => (
          <a key={c.label} href={c.href} onClick={() => track("cta_clicked", { cta: c.label.toLowerCase().replaceAll(" ", "_"), surface: "dashboard", authenticated: true })} className="rounded-xl border border-slate-800 bg-slate-900/60 p-4 hover:border-cyan-500/50">
            <span className="block font-orbitron font-black uppercase tracking-wide text-cyan-300">{c.label}</span>
            <span className="mt-1 block text-xs text-slate-400">{c.desc}</span>
          </a>
        ))}
      </nav>
    </div>
  );

  // Landing order: the game title is always at the top, then an
  // active arcade game, or login/create account when logged out
  // with no arcade game.
  return (
    <div className="flex flex-col items-center py-8 w-full max-w-4xl mx-auto relative overflow-hidden">
      <div className="scanline" />
      {hero}
      {tutorialLink}
      <PWAInstallCard />
      {isAuthenticated ? (
        dashboard
      ) : arcadeStatus?.exists ? (
        <>{callToAction}{learnLink}</>
      ) : (
        <>
          <div className="w-full flex justify-center mb-12">{accountPitch(false)}</div>
          {callToAction}{learnLink}
        </>
      )}
    </div>
  );
};

// --- GameManager Component ---
const GameManager: React.FC<{ isAuthenticated: boolean }> = ({
  isAuthenticated,
}) => {
  return (
    <div className="min-h-screen text-slate-100 selection:bg-cyan-500 selection:text-white font-rajdhani bg-[#020617]">
      <div className="p-4 md:p-8 flex flex-col items-center">
        <Nav />
        <MainMenuUI isAuthenticated={isAuthenticated} />
      </div>
    </div>
  );
};

export default GameManager; // Export GameManager as the default export
