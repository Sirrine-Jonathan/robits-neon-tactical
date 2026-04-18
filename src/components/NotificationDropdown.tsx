import React, { useState, useEffect, useRef } from "react";
import { Bell, Check, Trash2, ExternalLink, X } from "lucide-react";
import { API_BASE_URL } from "../../constants";
import { useAuth } from "../contexts/AuthContext";
import { useNavigate } from "react-router-dom";

interface Notification {
  id: number;
  userId: number;
  type: string;
  title: string;
  message: string;
  payload: string | null;
  isRead: boolean;
  createdAt: string;
}

const NotificationDropdown: React.FC = () => {
  const { token } = useAuth();
  const navigate = useNavigate();
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [isOpen, setIsOpen] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);
  const dropdownRef = useRef<HTMLDivElement>(null);

  const fetchNotifications = async () => {
    if (!token) return;
    try {
      const res = await fetch(`${API_BASE_URL}/get-notifications`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        const data = await res.json();
        setNotifications(data.notifications || []);
        setUnreadCount(
          (data.notifications || []).filter((n: Notification) => !n.isRead)
            .length
        );
      }
    } catch (err) {
      console.error("Failed to fetch notifications", err);
    }
  };

  useEffect(() => {
    fetchNotifications();
    const interval = setInterval(fetchNotifications, 10000); // Poll every 10s
    return () => clearInterval(interval);
  }, [token]);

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

  const markAsRead = async (ids: number[] = []) => {
    try {
      await fetch(`${API_BASE_URL}/mark-notifications-read`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ notificationIds: ids }),
      });
      fetchNotifications();
    } catch (err) {
      console.error("Failed to mark notifications", err);
    }
  };

  const dismissNotification = async (e: React.MouseEvent, id: number) => {
    e.stopPropagation(); // Prevent card click

    // Optimistically update UI
    const previousNotifications = [...notifications];
    setNotifications((prev) => prev.filter((n) => n.id !== id));
    setUnreadCount((prev) => {
      const isUnread = previousNotifications.find((n) => n.id === id && !n.isRead);
      return isUnread ? Math.max(0, prev - 1) : prev;
    });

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
      
      // No need to fetchNotifications if successful, we are already up to date
    } catch (err) {
      console.error("Failed to dismiss notification", err);
      // Revert optimistic update
      setNotifications(previousNotifications);
      setUnreadCount(
          previousNotifications.filter((n) => !n.isRead).length
      );
    }
  };

  const handleNotificationClick = (n: Notification) => {
    if (!n.isRead) {
      markAsRead([n.id]);
    }

    if (n.payload) {
      try {
        const data = JSON.parse(n.payload);
        // Handle navigation for invite, game_start, and turn_execution
        if (
          ["invite", "game_start", "turn_execution", "move_reminder"].includes(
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
        onClick={() => setIsOpen(!isOpen)}
        className="relative p-2 text-slate-200 hover:text-cyan-400 hover:bg-slate-800/50 rounded transition-all"
      >
        <Bell size={18} />
        {unreadCount > 0 && (
          <span className="absolute top-1 right-1 w-2.5 h-2.5 bg-rose-500 rounded-full border border-slate-900 animate-pulse" />
        )}
      </button>

      {isOpen && (
        <div className="
                fixed inset-x-0 mx-auto w-[90vw] max-w-[calc(100vw-2rem)] top-16 /* Mobile: fixed, centered, 90vw width, below header */
                sm:absolute sm:mt-2 sm:w-80 sm:right-0 sm:left-auto sm:translate-x-0 sm:top-auto /* Desktop: absolute, right-aligned, fixed width, below bell */
                bg-slate-900 border border-slate-700 rounded-lg shadow-2xl z-[100] overflow-hidden animate-in fade-in slide-in-from-top-2 duration-200">
          <div className="p-3 border-b border-slate-800 flex justify-between items-center bg-slate-950/50">
            <span className="text-xs font-bold text-slate-200 uppercase tracking-wider">
              Notifications
            </span>
            {unreadCount > 0 && (
              <button
                onClick={() => markAsRead()}
                className="text-[10px] text-cyan-400 hover:text-cyan-300 flex items-center gap-1 font-bold uppercase"
              >
                <Check size={12} /> Mark all read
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
                  onClick={() => handleNotificationClick(n)}
                  className={`p-3 border-b border-slate-800 last:border-0 cursor-pointer transition-colors group relative ${
                    n.isRead
                      ? "bg-slate-900 opacity-60"
                      : "bg-slate-800/30 hover:bg-slate-800/60"
                  }`}
                >
                  <button
                    onClick={(e) => dismissNotification(e, n.id)}
                    className="absolute top-2 right-2 p-1 text-slate-300 hover:text-rose-500 hover:bg-rose-500/10 rounded transition-all z-10"
                  >
                    <X size={14} />
                  </button>

                  <div className="flex justify-between items-start mb-1 pr-4">
                    <span
                      className={`text-xs font-bold ${n.isRead ? "text-slate-200" : "text-cyan-400"} uppercase tracking-tight`}
                    >
                      {n.title}
                    </span>
                    <span className="text-[10px] text-slate-400 font-mono">
                      {new Date(n.createdAt).toLocaleTimeString([], {
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                    </span>
                  </div>
                  <p className="text-xs text-slate-100 mb-2 leading-relaxed font-rajdhani">
                    {n.message}
                  </p>
                  {n.type === "invite" && (
                    <div className="mt-2">
                      <span className="inline-flex items-center gap-1 px-2 py-1 bg-cyan-900/30 text-cyan-400 text-[10px] font-bold uppercase rounded border border-cyan-500/30 group-hover:bg-cyan-900/50 transition-colors">
                        <ExternalLink size={10} /> Join Mission
                      </span>
                    </div>
                  )}
                  {["game_start", "turn_execution", "move_reminder"].includes(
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

