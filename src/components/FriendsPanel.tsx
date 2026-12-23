import React, { useEffect, useState } from "react";
import { API_BASE_URL } from "../game/utils";
import { useAuth } from "../contexts/AuthContext";
import { toast } from "sonner";
import PlayerCard from "./PlayerCard";
import PlayerSearch from "./PlayerSearch";
import { usePolling } from "../hooks/usePolling";
import { track } from "../analytics";

type Person = { userId: string; username: string; avatarUrl?: string | null };

/** Friends list + recent opponents. Invite happens from a match room. */
export default function FriendsPanel() {
  const { token } = useAuth();
  const [friends, setFriends] = useState<Person[]>([]);
  const [recent, setRecent] = useState<Person[]>([]);
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    if (!token) return;
    try {
      const res = await fetch(`${API_BASE_URL}/friends`, {
        headers: { Authorization: `Bearer ${token}` },
        cache: "no-store",
      });
      if (!res.ok) return;
      const data = await res.json();
      setFriends(data.friends || []);
      setRecent(data.recentOpponents || []);
    } catch { /* panel is best-effort */ }
  };
  useEffect(() => { load(); }, [token]);
  // Keep friends/recent opponents current without a manual refresh
  // (someone adding you, new recent opponents after a match).
  usePolling(load, 15000, !!token);

  const remove = async (friend: Person) => {
    // Optimistic: list updates immediately, toast confirms, reload
    // reconciles with the server (and restores on failure).
    setFriends((prev) => prev.filter((f) => f.userId !== friend.userId));
    const res = await fetch(`${API_BASE_URL}/friends`, {
      method: "DELETE",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify({ friendId: friend.userId }),
    }).catch(() => null);
    if (res?.ok) { track("friend_removed", { source: "friends_panel", friends_bucket: friends.length <= 1 ? "0" : friends.length <= 3 ? "1-3" : "4+" }); toast.success(`${friend.username} removed from friends.`); }
    else toast.error(`Could not remove ${friend.username}.`);
    load();
  };

  const addById = async (username: string) => {
    setError(null);
    const res = await fetch(`${API_BASE_URL}/friends`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify({ username }),
    }).catch(() => null);
    if (res?.ok) {
      // The POST returns the added friend; put them in the list right
      // away instead of waiting on a reload that may come back cached.
      const data = await res.json().catch(() => ({}));
      if (data.friend) {
        setFriends((prev) => prev.some((f) => f.userId === data.friend.userId) ? prev : [...prev, data.friend]);
      }
      track("friend_added", { source: "friends_panel", friends_bucket: friends.length < 1 ? "1" : friends.length <= 3 ? "2-4" : "5+" });
      toast.success(`${username} added to friends.`);
      load();
    } else { const d = await res?.json().catch(() => ({})); setError(d?.message || "Could not add friend."); }
  };

  return (
    <section aria-labelledby="friends-heading" className="bg-slate-900/50 border border-slate-800 rounded-xl p-4 space-y-3">
      <h2 id="friends-heading" className="text-sm font-black text-slate-300 uppercase tracking-widest">Friends</h2>
      <PlayerSearch
        placeholder="Search operators to add..."
        renderActions={(u) => friends.some((f) => f.username === u.username) ? (
          <span className="text-[10px] text-slate-500 font-bold uppercase tracking-wider">Friend</span>
        ) : (
          <button onClick={() => addById(u.username)} aria-label={`Add ${u.username} as friend`}
            className="bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold px-3 py-1.5 rounded text-xs uppercase tracking-wider">Add</button>
        )}
      />
      {error && <p id="friend-error" role="alert" className="text-rose-400 text-xs font-bold">{error}</p>}
      {friends.length === 0 ? (
        <p className="text-slate-500 text-xs">No friends yet. Add operators to invite them in one tap from a match room.</p>
      ) : (
        <ul className="space-y-1">
          {friends.map((f) => (
            <li key={f.userId} className="text-sm">
              <PlayerCard username={f.username} robotShape={f.robotShape} patternPreset={f.patternPreset} patternScale={f.patternScale} patternBg={f.patternBg} patternFg={f.patternFg} avatarSizeClass="h-7 w-7" nameClassName="text-slate-200">
                <span className="flex justify-end"><button onClick={() => remove(f)} aria-label={`Remove ${f.username} from friends`} className="text-[10px] text-rose-400 hover:text-rose-300 font-bold uppercase tracking-wider">Remove</button></span>
              </PlayerCard>
            </li>
          ))}
        </ul>
      )}
      {recent.filter((r) => !friends.some((f) => f.userId === r.userId)).length > 0 && (
        <>
          <h3 className="text-[10px] font-black text-slate-500 uppercase tracking-widest pt-2">Recent opponents</h3>
          <ul className="space-y-1">
            {recent.filter((r) => !friends.some((f) => f.userId === r.userId)).map((r) => (
              <li key={r.userId} className="text-sm">
                <PlayerCard username={r.username} robotShape={r.robotShape} patternPreset={r.patternPreset} patternScale={r.patternScale} patternBg={r.patternBg} patternFg={r.patternFg} avatarSizeClass="h-7 w-7" nameClassName="text-slate-300">
                  <span className="flex justify-end"><button onClick={() => addById(r.username)} aria-label={`Add ${r.username} as friend`} className="text-[10px] text-cyan-400 hover:text-cyan-300 font-bold uppercase tracking-wider">Add friend</button></span>
                </PlayerCard>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
