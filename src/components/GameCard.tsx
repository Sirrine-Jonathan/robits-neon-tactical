import React from "react";
import { Link } from "react-router-dom";
import { Play, Clock, User, Users, Lock } from "lucide-react";

import { MAX_PLAYERS } from "../game/utils";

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
          to={`/game/${game.gameId}`}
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
            {game.hostName && (
              <div className="flex items-center gap-1 text-[10px] bg-slate-950 text-slate-400 px-1.5 py-0.5 rounded border border-slate-800">
                <User size={10} />
                <span className="font-bold truncate max-w-[100px]">
                  {game.hostName}
                </span>
              </div>
            )}
          </div>
        </Link>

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
          </div>

          {/* Status */}
          <span
            className={`px-1.5 py-0.5 rounded text-[10px] ${
              isActive
                ? "bg-emerald-900/30 text-emerald-400 border border-emerald-500/30"
                : "bg-yellow-900/30 text-yellow-400 border border-yellow-500/30"
            }`}
          >
            {game.status}
          </span>

          {/* Time */}
          {(game.lastTurnAt || game.createdAt) && (
            <div className="flex items-center gap-1 ml-auto md:ml-0 opacity-70">
              <Clock size={10} />
              <span>{getTimeString(game.lastTurnAt || game.createdAt)}</span>
            </div>
          )}
        </div>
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
