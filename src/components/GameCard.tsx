import React from "react";
import { Link } from "react-router-dom";
import { Clock, User, Users, Lock, Coins, Hourglass } from "lucide-react";

import { MAX_PLAYERS } from "../game/utils";
import ProfileLink from "./ProfileLink";
import UserAvatar from "./UserAvatar";
import PlayerCard from "./PlayerCard";
import PlayerTags from "./PlayerTags";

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
  isHost?: boolean;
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
  const youAreHost = players.some(
    (p) => p.isYou && (p.isHost ?? p.username === game.hostName)
  );
  // A waiting game you host with enough players is not really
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

  // Layout (Jonathan, Dec 23): a clear header at the very top with
  // the locked-in percentage at its top-right, content immediately
  // below the header (never vertically centered), player rows
  // left-aligned at every width, and no arrow/play icon next to
  // the turn (it read as an accordion toggle).
  return (
    <div
      data-testid="game-card"
      className={`flex h-full flex-col items-stretch gap-3 rounded-lg border bg-slate-900 p-4 text-left shadow-lg transition-all ${
        isJoined
          ? "border-fuchsia-500/30 hover:border-fuchsia-500 shadow-[0_0_15px_rgba(217,70,239,0.1)]"
          : "border-slate-800 hover:border-cyan-500/50"
      } ${className}`}
    >
      {/* Header: name + host at top-left, percentage at top-right. */}
      <div data-testid="game-card-header" className="flex w-full items-start gap-3">
        <div className="min-w-0 flex-1 space-y-1.5 text-left">
          <Link
            to={`/game/${(game as any).publicId || game.gameId}`}
            className="group block min-w-0"
            onClick={(e) => e.stopPropagation()}
          >
            <span
              className={`block truncate text-lg font-bold uppercase tracking-tight group-hover:underline ${
                isJoined ? "text-fuchsia-100" : "text-cyan-100"
              }`}
            >
              {game.name || `Game #${game.gameId}`}
            </span>
          </Link>
          {game.hostName && (
            <div className="flex w-fit max-w-full items-center gap-1 rounded border border-slate-800 bg-slate-950 px-1.5 py-0.5 text-[10px] text-slate-400">
              <User size={10} aria-hidden="true" />
              <span className="inline-flex max-w-full min-w-0 flex-nowrap items-center gap-1">{(() => { const host = players.find((pl: any) => pl.isHost ?? pl.username === game.hostName) as any; return <UserAvatar username={game.hostName} robotShape={host?.robotShape} patternPreset={host?.patternPreset} patternScale={host?.patternScale} patternBg={host?.patternBg} patternFg={host?.patternFg} sizeClass="h-5 w-5" />; })()}<span className="min-w-0 truncate max-w-[100px]"><ProfileLink username={game.hostName} className="font-bold" /></span><PlayerTags isHost isBot={game.hostIsBot} name={game.hostName} /></span>
              {youAreHost && <span className="shrink-0 font-black uppercase tracking-widest text-fuchsia-300">(you)</span>}
            </div>
          )}
        </div>
        {isActive && <div className="ml-auto shrink-0">{submittedDonut}</div>}
      </div>

      {/* Details row, immediately below the header. */}
      <div data-testid="game-card-details" className="flex flex-wrap items-center gap-x-3 gap-y-1 text-left text-xs font-bold uppercase tracking-wider text-slate-400">
        <span
          className={`rounded px-1.5 py-0.5 text-[10px] ${
            isActive || readyToStart
              ? "border border-emerald-500/30 bg-emerald-900/30 text-emerald-400"
              : "border border-yellow-500/30 bg-yellow-900/30 text-yellow-400"
          }`}
        >
          {readyToStart ? "Ready to start" : game.status}
        </span>
        {game.isRematch && (
          <span className="rounded border border-fuchsia-500/30 bg-fuchsia-900/30 px-1.5 py-0.5 text-[10px] text-fuchsia-300">
            Play again{game.status === "waiting" ? ` — ${game.rematchOptInCount ?? 0} opted in` : ""}
          </span>
        )}
        {!isWaiting && <span className="text-slate-300">Turn {game.currentTurn}</span>}
        <span className="flex items-center gap-1">
          <Users size={10} aria-hidden="true" />
          <span className={game.playersCount >= maxPlayers ? "text-rose-400" : ""}>
            {game.playersCount}/{maxPlayers} Ops
          </span>
          {(game.botCount ?? 0) > 0 && (
            <span>{game.humanCount ?? 0} human{(game.humanCount ?? 0) === 1 ? "" : "s"} · {game.botCount} bot{(game.botCount ?? 0) === 1 ? "" : "s"}</span>
          )}
        </span>
        {(game.lastTurnAt || game.createdAt) && (
          <span className="flex items-center gap-1">
            <Clock size={10} aria-hidden="true" />
            <span>{getTimeString(game.lastTurnAt || game.createdAt)}</span>
          </span>
        )}
      </div>

      {/* Players: coins + who has locked in. Rows always start at
          the card's left edge, on desktop and mobile alike. */}
      {players.length > 0 && (
        <ul aria-label="Players" className="flex w-full flex-col items-stretch gap-y-1.5 text-left text-xs">
          {players.map((player, playerIndex) => (
            <li
              key={`${player.username}-${playerIndex}`}
              className={`w-full text-left ${player.isYou ? "font-bold text-cyan-300" : "text-slate-300"}`}
            >
              <PlayerCard username={player.username} robotShape={player.robotShape} patternPreset={player.patternPreset} patternScale={player.patternScale} patternBg={player.patternBg} patternFg={player.patternFg} avatarSizeClass="h-6 w-6" isHost={player.isHost ?? player.username === game.hostName} isBot={player.isBot} nameSuffix={player.isYou ? "(you)" : undefined}>
                <span className="flex flex-wrap items-center gap-x-3 gap-y-0.5">
                  <span className="flex items-center gap-0.5 font-bold text-yellow-400"><Coins size={10} aria-hidden="true" /> {player.coins}</span>
                  {isActive && (player.hasLockedMoves ? (
                    <span className="flex items-center gap-0.5 text-[10px] font-bold uppercase text-emerald-400"><Lock size={10} aria-hidden="true" /> Locked in</span>
                  ) : (
                    <span className="flex items-center gap-0.5 text-[10px] font-bold uppercase text-slate-500"><Hourglass size={10} aria-hidden="true" /> Programming</span>
                  ))}
                </span>
              </PlayerCard>
            </li>
          ))}
        </ul>
      )}

      {/* Submission status: deadline + whether we're waiting on you */}
      {isActive && (timeLeft || youLocked !== undefined) && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-left text-[11px] font-bold uppercase tracking-wider">
          {timeLeft && (
            <span className="flex items-center gap-1 text-slate-400">
              <Clock size={10} aria-hidden="true" /> {timeLeft}
            </span>
          )}
          {youLocked !== undefined &&
            (youLocked ? (
              <span className="text-emerald-400">Your program is locked in</span>
            ) : (
              <span className="text-fuchsia-300">Waiting on your program</span>
            ))}
        </div>
      )}

      {/* Action: pinned to the card foot, full width on mobile. */}
      <button
        onClick={(e) => {
          e.stopPropagation();
          onAction();
        }}
        className={`mt-auto min-h-[44px] w-full rounded px-6 py-2 text-xs font-black uppercase tracking-wider transition-all active:scale-95 sm:w-auto sm:self-end sm:text-sm ${
          isJoined
            ? "bg-fuchsia-600 text-white shadow-[0_0_10px_rgba(217,70,239,0.4)] hover:bg-fuchsia-500"
            : "border border-slate-700 bg-slate-800 text-emerald-400 hover:border-emerald-500 hover:bg-emerald-600 hover:text-white"
        }`}
      >
        {actionLabel}
      </button>
    </div>
  );
};

export default GameCard;
