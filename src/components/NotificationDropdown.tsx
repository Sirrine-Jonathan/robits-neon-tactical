import React, { useState, useEffect, useRef } from "react";
import { Bell, Trash2, ExternalLink, X } from "lucide-react";
import { API_BASE_URL } from "../game/utils";
import { useAuth } from "../contexts/AuthContext";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { usePolling, POLL_INTERVALS } from "../hooks/usePolling";
import { bucketCount, track } from "../analytics";

interface Notification {
  id: number;
  userId: number;
  type: string;
  title: string;
  message: string;
  payload: string | null;
  createdAt: string;
}

const NotificationDropdown: React.FC = () => {
  const { token } = useAuth();
  const navigate = useNavigate();
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [isOpen, setIsOpen] = useState(false);
  const [joiningGameId, setJoiningGameId] = useState<number | null>(null);
  const dropdownRef = useRef<HTMLDivElement>(null);
  // IDs seen on the previous poll; null until the first load so we
  // don't toast the whole backlog on page load.
  const seenIdsRef = useRef<Set<number> | null>(null);

  const fetchNotifications = async () => {
    if (!token) return;
    try {
      const res = await fetch(`${API_BASE_URL}/get-notifications`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        const data = await res.json();
        const incoming: Notification[] = data.notifications || [];
        // Toast anything that arrived since the last poll so invites
        // and game starts are noticed even with the dropdown closed.
        if (seenIdsRef.current) {
          for (const n of incoming) {
            if (!seenIdsRef.current.has(n.id)) {
              toast.info(n.title, { description: n.message || undefined });
            }
          }
        }
        seenIdsRef.current = new Set(incoming.map((n) => n.id));
        setNotifications(incoming);
      }
    } catch (err) {
      console.error("Failed to fetch notifications", err);
    }
  };

  useEffect(() => {
    seenIdsRef.current = null;
    fetchNotifications();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  // Invites/notifications appear without a refresh; pauses in
  // background tabs and refetches on focus (see usePolling).
  usePolling(fetchNotifications, POLL_INTERVALS.notifications, !!token);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (
        dropdownRef.current &&
        !dropdownRef.current.contains(event.target as Node)
      ) {
        setIsOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const dismissAll = async () => {
    // Optimistically update UI
    const previousNotifications = [...notifications];
    setNotifications([]);

    try {
      const res = await fetch(`${API_BASE_URL}/dismiss-notification`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({}), // Empty body to dismiss all
      });

      if (!res.ok) throw new Error("Failed to dismiss all");
    } catch (err) {
      console.error("Failed to dismiss all notifications", err);
      // Revert optimistic update
      setNotifications(previousNotifications);
    }
  };

  const dismissNotification = async (e: React.MouseEvent, id: number) => {
    e.stopPropagation(); // Prevent card click

    // Optimistically update UI
    const previousNotifications = [...notifications];
    setNotifications((prev) => prev.filter((n) => n.id !== id));

    try {
      const res = await fetch(`${API_BASE_URL}/dismiss-notification`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ notificationId: id }),
      });
      
      if (!res.ok) throw new Error("Failed to dismiss");
    } catch (err) {
      console.error("Failed to dismiss notification", err);
      // Revert optimistic update
      setNotifications(previousNotifications);
    }
  };

  // Accept an invite in place: join the game, confirm, and land in
  // the game room already joined (no refresh, no second JOIN click).
  const acceptInvite = async (e: React.MouseEvent, n: Notification) => {
    e.stopPropagation();
    let gameId: number | null = null;
    try {
      gameId = n.payload ? JSON.parse(n.payload).gameId : null;
    } catch {
      gameId = null;
    }
    if (!gameId || joiningGameId !== null) return;

    setJoiningGameId(gameId);
    try {
      const res = await fetch(`${API_BASE_URL}/join-game`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ gameId }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.message || "Failed to join game");
      }
      track("invite_accepted", { source: "notification", notification_type: n.type });
      track("match_joined", { source: "notification_invite" });
      toast.success("Invite accepted. You joined the game.");
      const syntheticEvent = { stopPropagation: () => {} } as React.MouseEvent;
      dismissNotification(syntheticEvent, n.id);
      setIsOpen(false);
      navigate(`/game/${gameId}`);
    } catch (err: any) {
      toast.error(err.message || "Failed to join game");
      // Refresh so a stale invite (game full/started) is corrected.
      fetchNotifications();
    } finally {
      setJoiningGameId(null);
    }
  };

  // Play again invitees already have a slot; accepting = opting in
  // (join-game would reject them as already joined). Auto-starts
  // server-side when this was the last operator.
  const acceptRematch = async (e: React.MouseEvent, n: Notification) => {
    e.stopPropagation();
    let gameId: number | null = null;
    try { gameId = n.payload ? JSON.parse(n.payload).gameId : null; } catch { gameId = null; }
    if (!gameId || joiningGameId !== null) return;
    setJoiningGameId(gameId);
    try {
      const res = await fetch(`${API_BASE_URL}/rematch-opt-in`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ gameId }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.message || "Opt-in failed");
      track("rematch_opted_in", { surface: "notification", started: !!data.started });
      if (data.started) track("rematch_started", { surface: "notification" });
      toast.success(data.started ? "Everyone is in. Battle started!" : "You are in to play again.");
      const syntheticEvent = { stopPropagation: () => {} } as React.MouseEvent;
      dismissNotification(syntheticEvent, n.id);
      setIsOpen(false);
      navigate(`/game/${gameId}`);
    } catch (err: any) {
      toast.error(err.message || "Opt-in failed");
      fetchNotifications();
    } finally { setJoiningGameId(null); }
  };

  const handleNotificationClick = (n: Notification) => {
    track("notification_clicked", { notification_type: String(n.type).toLowerCase() });
    // Dismiss the notification upon interacting with it
    const syntheticEvent = { stopPropagation: () => {} } as React.MouseEvent;
    dismissNotification(syntheticEvent, n.id);

    if (n.payload) {
      try {
        const data = JSON.parse(n.payload);
        // Handle navigation for invite, game_start, and turn_execution
        if (
          ["invite", "rematch_invite", "game_start", "turn_execution", "move_reminder"].includes(
            n.type
          ) &&
          data.gameId
        ) {
          navigate(`/game/${data.gameId}`);
          setIsOpen(false);
        }
      } catch (e) {
        console.error("Invalid payload", e);
      }
    }
  };

  return (
    <div className="relative" ref={dropdownRef}>
      <button
        onClick={() => { if (!isOpen) track("notification_opened", { unread_bucket: bucketCount(notifications.length) }); setIsOpen(!isOpen); }}
        aria-label={notifications.length > 0 ? `Notifications, ${notifications.length} unread` : "Notifications"}
        aria-expanded={isOpen}
        className="relative p-2 text-slate-400 hover:text-cyan-400 hover:bg-slate-800/50 rounded transition-all"
      >
        <Bell size={18} />
        {notifications.length > 0 && (
          <span className="absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] px-1 flex items-center justify-center bg-rose-500 text-white text-[10px] font-black rounded-full border border-slate-900 animate-pulse">
            {notifications.length > 9 ? "9+" : notifications.length}
          </span>
        )}
      </button>

      {isOpen && (
        <div className="
                fixed inset-x-0 mx-auto w-[90vw] max-w-[calc(100vw-2rem)] top-16 /* Mobile: fixed, centered, 90vw width, below header */
                sm:absolute sm:mt-2 sm:w-80 sm:right-0 sm:left-auto sm:translate-x-0 sm:top-auto /* Desktop: absolute, right-aligned, fixed width, below bell */
                bg-slate-900 border border-slate-700 rounded-lg shadow-2xl z-[100] overflow-hidden animate-in fade-in slide-in-from-top-2 duration-200">
          <div className="p-3 border-b border-slate-800 flex justify-between items-center bg-slate-950/50">
            <span className="text-xs font-bold text-slate-400 uppercase tracking-wider">
              Notifications
            </span>
            {notifications.length > 0 && (
              <button
                onClick={() => dismissAll()}
                className="text-[10px] text-rose-400 hover:text-rose-300 flex items-center gap-1 font-bold uppercase transition-colors"
              >
                <Trash2 size={12} /> Dismiss All
              </button>
            )}
          </div>

          <div className="max-h-80 overflow-y-auto">
            {notifications.length === 0 ? (
              <div className="p-8 text-center text-slate-400 text-xs italic font-rajdhani">
                No new signals.
              </div>
            ) : (
              notifications.map((n) => (
                <div
                  key={n.id}
                  role="button"
                  tabIndex={0}
                  aria-label={`${n.title}. ${n.message || ""}`}
                  onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); handleNotificationClick(n); } }}
                  onClick={() => handleNotificationClick(n)}
                  className="p-3 border-b border-slate-800 last:border-0 cursor-pointer transition-colors group relative bg-slate-800/30 hover:bg-slate-800/60"
                >
                  <button
                    aria-label={`Dismiss notification: ${n.title}`}
                    onClick={(e) => dismissNotification(e, n.id)}
                    className="absolute top-2 right-2 p-1 text-slate-500 hover:text-rose-500 hover:bg-rose-500/10 rounded transition-all z-10"
                  >
                    <X size={14} />
                  </button>

                  <div className="flex justify-between items-start mb-1 pr-4">
                    <span className="text-xs font-bold text-cyan-400 uppercase tracking-tight">
                      {n.title}
                    </span>
                    <span className="text-[10px] text-slate-400 font-mono">
                      {new Date(n.createdAt).toLocaleTimeString([], {
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                    </span>
                  </div>
                  <p className="text-xs text-slate-300 mb-2 leading-relaxed font-rajdhani">
                    {n.message}
                  </p>
                  {n.type === "invite" && (
                    <div className="mt-2 flex gap-2">
                      <button
                        onClick={(e) => acceptInvite(e, n)}
                        disabled={joiningGameId !== null}
                        className="inline-flex items-center gap-1 px-2 py-1 bg-cyan-500 hover:bg-cyan-400 disabled:opacity-50 text-slate-950 text-[10px] font-black uppercase rounded border border-cyan-400 transition-colors"
                      >
                        <ExternalLink size={10} />
                        {joiningGameId !== null ? "Joining..." : "Accept & Join"}
                      </button>
                      <span className="inline-flex items-center gap-1 px-2 py-1 bg-cyan-900/30 text-cyan-400 text-[10px] font-bold uppercase rounded border border-cyan-500/30 group-hover:bg-cyan-900/50 transition-colors">
                        View Mission
                      </span>
                    </div>
                  )}
                  {n.type === "rematch_invite" && (
                    <div className="mt-2">
                      <button
                        onClick={(e) => acceptRematch(e, n)}
                        disabled={joiningGameId !== null}
                        className="inline-flex items-center gap-1 px-2 py-1 bg-fuchsia-500 hover:bg-fuchsia-400 disabled:opacity-50 text-white text-[10px] font-black uppercase rounded border border-fuchsia-400 transition-colors"
                      >
                        <ExternalLink size={10} />
                        {joiningGameId !== null ? "Opting in..." : "Opt in to play again"}
                      </button>
                    </div>
                  )}
                  {["rematch_invite", "game_start", "turn_execution", "move_reminder"].includes(
                    n.type
                  ) && (
                    <div className="mt-2">
                      <span className="inline-flex items-center gap-1 px-2 py-1 bg-emerald-900/30 text-emerald-400 text-[10px] font-bold uppercase rounded border border-emerald-500/30 group-hover:bg-emerald-900/50 transition-colors">
                        <ExternalLink size={10} /> View Mission
                      </span>
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
};

export default NotificationDropdown;
