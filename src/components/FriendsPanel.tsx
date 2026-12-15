import React, { useEffect, useState } from "react";
import { API_BASE_URL } from "../game/utils";
import { useAuth } from "../contexts/AuthContext";
import { toast } from "sonner";
import ProfileLink from "./ProfileLink";
import UserAvatar from "./UserAvatar";

type Person = { userId: string; username: string; avatarUrl?: string | null };

/** Friends list + recent opponents. Invite happens from a match room. */
export default function FriendsPanel() {
  const { token } = useAuth();
  const [friends, setFriends] = useState<Person[]>([]);
  const [recent, setRecent] = useState<Person[]>([]);
  const [callsign, setCallsign] = useState("");
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    if (!token) return;
    try {
      const res = await fetch(`${API_BASE_URL}/friends`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) return;
      const data = await res.json();
      setFriends(data.friends || []);
      setRecent(data.recentOpponents || []);
    } catch { /* panel is best-effort */ }
  };
  useEffect(() => { load(); }, [token]);

  const add = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      const res = await fetch(`${API_BASE_URL}/friends`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ username: callsign.trim() }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || "Could not add friend.");
      toast.success(`${data.friend.username} added to friends.`);
      setCallsign("");
      load();
    } catch (err: any) { setError(err.message); }
  };

  const remove = async (friendId: string) => {
    await fetch(`${API_BASE_URL}/friends`, {
      method: "DELETE",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify({ friendId }),
    }).catch(() => {});
    load();
  };

  const addById = async (username: string) => {
    setCallsign(username);
    const res = await fetch(`${API_BASE_URL}/friends`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify({ username }),
    }).catch(() => null);
    if (res?.ok) { toast.success(`${username} added to friends.`); load(); }
  };

  return (
    <section aria-labelledby="friends-heading" className="bg-slate-900/50 border border-slate-800 rounded-xl p-4 space-y-3">
      <h2 id="friends-heading" className="text-sm font-black text-slate-300 uppercase tracking-widest">Friends</h2>
      <form onSubmit={add} className="flex gap-2">
        <label htmlFor="friend-callsign" className="sr-only">Friend callsign</label>
        <input
          id="friend-callsign" value={callsign} onChange={(e) => setCallsign(e.target.value)}
          placeholder="Add by callsign" autoComplete="off"
          aria-invalid={!!error} aria-describedby={error ? "friend-error" : undefined}
          className="flex-1 bg-slate-950 border border-slate-700 rounded px-3 py-2 text-sm text-slate-200"
        />
        <button type="submit" className="bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold px-4 rounded text-xs uppercase tracking-wider">Add</button>
      </form>
      {error && <p id="friend-error" role="alert" className="text-rose-400 text-xs font-bold">{error}</p>}
      {friends.length === 0 ? (
        <p className="text-slate-500 text-xs">No friends yet. Add operators to invite them in one tap from a match room.</p>
      ) : (
        <ul className="space-y-1">
          {friends.map((f) => (
            <li key={f.userId} className="flex items-center gap-2 text-sm">
              <UserAvatar username={f.username} avatarUrl={f.avatarUrl} sizeClass="h-7 w-7" />
              <ProfileLink username={f.username} className="font-bold text-slate-200" />
              <button onClick={() => remove(f.userId)} aria-label={`Remove ${f.username} from friends`}
                className="ml-auto text-[10px] text-rose-400 hover:text-rose-300 font-bold uppercase tracking-wider">Remove</button>
            </li>
          ))}
        </ul>
      )}
      {recent.filter((r) => !friends.some((f) => f.userId === r.userId)).length > 0 && (
        <>
          <h3 className="text-[10px] font-black text-slate-500 uppercase tracking-widest pt-2">Recent opponents</h3>
          <ul className="space-y-1">
            {recent.filter((r) => !friends.some((f) => f.userId === r.userId)).map((r) => (
              <li key={r.userId} className="flex items-center gap-2 text-sm">
                <UserAvatar username={r.username} avatarUrl={r.avatarUrl} sizeClass="h-7 w-7" />
                <ProfileLink username={r.username} className="text-slate-300" />
                <button onClick={() => addById(r.username)} aria-label={`Add ${r.username} as friend`}
                  className="ml-auto text-[10px] text-cyan-400 hover:text-cyan-300 font-bold uppercase tracking-wider">Add friend</button>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
