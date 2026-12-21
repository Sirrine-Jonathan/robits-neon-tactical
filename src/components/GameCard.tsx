import React from "react";
import { Link } from "react-router-dom";
import { Play, Clock, User, Users, Lock, Coins, Hourglass } from "lucide-react";

import { MAX_PLAYERS } from "../game/utils";
import ProfileLink from "./ProfileLink";
import UserAvatar from "./UserAvatar";
import PlayerCard from "./PlayerCard";
import BotBadge from "./BotBadge";

export interface GameCardPlayer {
  username: string;
  avatarUrl?: string | null;
  patternPreset?: string | null;
  robotShape?: string | null;
  patternScale?: number | null;
  patternBg?: string | null;
  patternFg?: string | null;
  coins: number;
  hasLockedMoves: boolean;
  isYou?: boolean;
  isBot?: boolean;
}

export interface GameCardData {
  gameId: number;
  name?: string;
  status: string;
  currentTurn: number;
  playersCount: number;
  createdAt: string;
  lastTurnAt?: string;
  hostName?: string;
  settings?: string;
  players?: GameCardPlayer[];
  lockedCount?: number;
  turnDeadlineAt?: string | null;
  isRematch?: boolean;
  humanCount?: number;
  botCount?: number;
  hostIsBot?: boolean;
  rematchOptInCount?: number;
}

interface GameCardProps {
  game: GameCardData;
  isJoined?: boolean;
  onAction: () => void;
  actionLabel?: string;
  className?: string;
}

const GameCard: React.FC<GameCardProps> = ({
  game,
  isJoined = false,
  onAction,
  actionLabel = isJoined ? "RE-ENTER" : "JOIN",
  className = "",
}) => {
  const isWaiting = game.status === "waiting";
  const isActive = game.status === "active";

  let maxPlayers = MAX_PLAYERS;
  try {
      if (game.settings) {
          const parsed = JSON.parse(game.settings);
          if (parsed.maxPlayers) maxPlayers = parsed.maxPlayers;
      }
  } catch(e) {}

  // Format relative time (e.g. "2h ago")
  const getTimeString = (dateStr?: string) => {
    if (!dateStr) return "";
    const diff = Date.now() - new Date(dateStr).getTime();
    const mins = Math.floor(diff / 60000);
    if (mins < 60) return `${mins}m ago`;
    const hours = Math.floor(mins / 60);
    if (hours < 24) return `${hours}h ago`;
    return `${Math.floor(hours / 24)}d ago`;
  };

  const players = game.players ?? [];
  const lockedCount =
    game.lockedCount ?? players.filter((p) => p.hasLockedMoves).length;
  const submittedPct =
    players.length > 0 ? Math.round((lockedCount / players.length) * 100) : 0;
  const youLocked = players.find((p) => p.isYou)?.hasLockedMoves;
  const youAreHost = Boolean(
    game.hostName && players.some((p) => p.isYou && p.username === game.hostName)
  );
  // A waiting match you host with enough players is not really
  // "waiting": it is ready for you to start it.
  const readyToStart = isWaiting && youAreHost && game.playersCount >= 2;

  // Time left to lock in a program before the turn times out
  // (server deadline: 24h after the last turn executed).
  const getTimeLeftString = () => {
    if (!game.turnDeadlineAt) return null;
    const msLeft = new Date(game.turnDeadlineAt).getTime() - Date.now();
    if (msLeft <= 0) return "Turn overdue";
    const totalMins = Math.floor(msLeft / 60000);
    const hours = Math.floor(totalMins / 60);
    const mins = totalMins % 60;
    return hours > 0 ? `${hours}h ${mins}m left to lock in` : `${mins}m left to lock in`;
  };
  const timeLeft = isActive ? getTimeLeftString() : null;

  // Donut showing the share of players who have locked in.
  const donutR = 15.9155; // circumference ~= 100, so dash = percent
  const submittedDonut = (
    <div
      className="relative w-11 h-11 shrink-0"
      role="img"
      aria-label={`${lockedCount} of ${players.length} players locked in (${submittedPct}%)`}
      data-testid="locked-in-donut"
    >
      <svg viewBox="0 0 36 36" className="w-11 h-11 -rotate-90">
        <circle cx="18" cy="18" r={donutR} fill="none" strokeWidth="4" className="stroke-slate-800" />
        <circle
          cx="18" cy="18" r={donutR} fill="none" strokeWidth="4"
          strokeDasharray={`${submittedPct} ${100 - submittedPct}`}
          strokeLinecap="round"
          className={submittedPct === 100 ? "stroke-emerald-400" : "stroke-fuchsia-500"}
        />
      </svg>
      <span className="absolute inset-0 flex items-center justify-center text-[10px] font-black text-slate-200">
        {submittedPct}%
      </span>
    </div>
  );

  return (
    <div
      className={`bg-slate-900 border rounded-lg p-4 flex flex-col md:flex-row justify-between items-start md:items-center gap-4 transition-all shadow-lg ${
        isJoined
          ? "border-fuchsia-500/30 hover:border-fuchsia-500 shadow-[0_0_15px_rgba(217,70,239,0.1)]"
          : "border-slate-800 hover:border-cyan-500/50"
      } ${className}`}
    >
      <div className="flex-grow space-y-2">
        {/* Header: Name + Host */}
        <Link
          to={`/game/${(game as any).publicId || game.gameId}`}
          className="flex-grow space-y-2 group"
          onClick={e => e.stopPropagation()}
        >
          <div className="flex items-center gap-2 flex-wrap">
            <div
              className={`font-bold text-lg uppercase tracking-tight group-hover:underline ${
                isJoined ? "text-fuchsia-100" : "text-cyan-100"
              }`}
            >
              {game.name || `Match #${game.gameId}`}
            </div>
          </div>
        </Link>
        {game.hostName && (
          <div className="flex items-center gap-1 text-[10px] bg-slate-950 text-slate-400 px-1.5 py-0.5 rounded border border-slate-800 w-fit">
            <User size={10} aria-hidden="true" />
            <span className="font-black uppercase tracking-widest text-cyan-400">Host</span>
            <span className="inline-flex items-center gap-1.5">{(() => { const host = players.find((pl: any) => pl.username === game.hostName) as any; return <UserAvatar username={game.hostName} robotShape={host?.robotShape} patternPreset={host?.patternPreset} patternScale={host?.patternScale} patternBg={host?.patternBg} patternFg={host?.patternFg} sizeClass="h-5 w-5" />; })()}<ProfileLink username={game.hostName} className="font-bold truncate max-w-[100px]" /></span>
            {youAreHost && <span className="font-black uppercase tracking-widest text-fuchsia-300">(you)</span>}
            {game.hostIsBot && <BotBadge name={game.hostName} />}
          </div>
        )}

        {/* Details Row */}
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-400 font-bold uppercase tracking-wider">
          
          {/* Turn (Only if active) */}
          {!isWaiting && (
            <div className="flex items-center gap-1 text-slate-300">
              <Play size={10} />
              <span>Turn {game.currentTurn}</span>
            </div>
          )}

          {/* Player Count */}
          <div className="flex items-center gap-1">
            <Users size={10} />
            <span className={game.playersCount >= maxPlayers ? "text-rose-400" : ""}>
                {game.playersCount}/{maxPlayers} Ops
            </span>
            {(game.botCount ?? 0) > 0 && (
              <span>{game.humanCount ?? 0} human{(game.humanCount ?? 0) === 1 ? "" : "s"} · {game.botCount} bot{(game.botCount ?? 0) === 1 ? "" : "s"}</span>
            )}
          </div>

          {/* Status */}
          <span
            className={`px-1.5 py-0.5 rounded text-[10px] ${
              isActive || readyToStart
                ? "bg-emerald-900/30 text-emerald-400 border border-emerald-500/30"
                : "bg-yellow-900/30 text-yellow-400 border border-yellow-500/30"
            }`}
          >
            {readyToStart ? "Ready to start" : game.status}
          </span>
          {game.isRematch && (
            <span className="px-1.5 py-0.5 rounded text-[10px] bg-fuchsia-900/30 text-fuchsia-300 border border-fuchsia-500/30">
              Rematch{game.status === "waiting" ? ` — ${game.rematchOptInCount ?? 0} opted in` : ""}
            </span>
          )}

          {/* Time */}
          {(game.lastTurnAt || game.createdAt) && (
            <div className="flex items-center gap-1 ml-auto md:ml-0">
              <Clock size={10} />
              <span>{getTimeString(game.lastTurnAt || game.createdAt)}</span>
            </div>
          )}
        </div>

        {/* Players: coins + who has locked in this turn */}
        {players.length > 0 && (
          <div className="flex items-center gap-3 pt-1">
            {isActive && submittedDonut}
            <ul className="flex flex-col gap-y-1.5 text-xs">
              {players.map((player, playerIndex) => (
                <li key={`${player.username}-${playerIndex}`} className={player.isYou ? "text-cyan-300 font-bold" : "text-slate-300"}>
                  <PlayerCard username={player.username} robotShape={player.robotShape} patternPreset={player.patternPreset} patternScale={player.patternScale} patternBg={player.patternBg} patternFg={player.patternFg} avatarSizeClass="h-6 w-6" nameSuffix={`${player.username === game.hostName ? " (host)" : ""}${player.isYou ? " (you)" : ""}`}>
                    <span className="flex items-center justify-between gap-2">
                      {player.isBot && <BotBadge name={player.username} />}
                      <span className="flex items-center gap-0.5 text-yellow-400 font-bold"><Coins size={10} /> {player.coins}</span>
                      {isActive && (player.hasLockedMoves ? (
                        <span className="flex items-center gap-0.5 text-emerald-400 font-bold uppercase text-[10px]"><Lock size={10} /> Locked in</span>
                      ) : (
                        <span className="flex items-center gap-0.5 text-slate-500 font-bold uppercase text-[10px]"><Hourglass size={10} /> Programming</span>
                      ))}
                    </span>
                  </PlayerCard>
                </li>
              ))}
            </ul>
          </div>
        )}

        {/* Submission status: deadline + whether we're waiting on you */}
        {isActive && (timeLeft || youLocked !== undefined) && (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-bold uppercase tracking-wider">
            {timeLeft && (
              <span className="flex items-center gap-1 text-slate-400">
                <Clock size={10} /> {timeLeft}
              </span>
            )}
            {youLocked !== undefined &&
              (youLocked ? (
                <span className="text-emerald-400">
                  Your program is locked in
                </span>
              ) : (
                <span className="text-fuchsia-300">
                  Waiting on your program
                </span>
              ))}
          </div>
        )}
      </div>

      {/* Action Button */}
      <button
        onClick={(e) => {
          e.stopPropagation();
          onAction();
        }}
        className={`px-6 py-2 rounded font-black transition-all transform active:scale-95 w-full md:w-auto uppercase tracking-wider text-xs md:text-sm ${
          isJoined
            ? "bg-fuchsia-600 hover:bg-fuchsia-500 text-white shadow-[0_0_10px_rgba(217,70,239,0.4)]"
            : "bg-slate-800 hover:bg-emerald-600 text-emerald-400 hover:text-white border border-slate-700 hover:border-emerald-500"
        }`}
      >
        {actionLabel}
      </button>
    </div>
  );
};

export default GameCard;
