import React, { useState } from "react";
import { TriangleAlert } from "lucide-react";
import { API_BASE_URL } from "../../constants";

/**
 * Danger zone: self-service account deletion. Requires typing the
 * exact callsign; the server re-checks it against the signed-in
 * account, so this can only ever delete your own account.
 */
const DeleteAccountSettings: React.FC<{
  token: string | null;
  username: string;
  onDeleted: () => void;
}> = ({ token, username, onDeleted }) => {
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const matches = confirm === username;

  const handleDelete = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!matches || busy) return;
    if (!token) {
      setError("Session expired. Please sign in again.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`${API_BASE_URL}/delete-account`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ confirmUsername: confirm }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data?.message || "Account deletion failed. Try again.");
      }
      onDeleted();
    } catch (err: any) {
      setError(err?.message || "Account deletion failed. Try again.");
      setBusy(false);
    }
  };

  return (
    <form
      onSubmit={handleDelete}
      className="bg-red-950/30 border border-red-900/60 p-4 rounded-xl space-y-3"
      aria-label="Delete account"
    >
      <h2 className="text-sm font-black text-red-300 uppercase tracking-widest flex items-center gap-2">
        <TriangleAlert size={16} aria-hidden="true" /> Danger Zone
      </h2>
      <p className="text-xs text-slate-300 leading-relaxed">
        Deleting your account is permanent. Your profile, friends, API
        tokens, webhooks, notifications, and sign-in are removed. Games
        you played stay in other players&apos; history with your robot
        shown as &ldquo;Deleted player&rdquo;. If you paid for the
        one-time unlock, it does not transfer to a new account and is
        not refunded automatically.
      </p>
      <div>
        <label
          htmlFor="delete-account-confirm"
          className="block text-xs font-bold text-slate-400 uppercase tracking-wider"
        >
          Type your callsign (<span className="normal-case">{username}</span>) to confirm
        </label>
        <input
          id="delete-account-confirm"
          type="text"
          autoComplete="off"
          value={confirm}
          onChange={(e) => setConfirm(e.target.value)}
          disabled={busy}
          aria-describedby={error ? "delete-account-error" : undefined}
          aria-invalid={!!error}
          className="mt-1 block w-full p-2 border border-red-900/60 rounded-md bg-slate-800 text-slate-100 disabled:opacity-50"
          placeholder={username}
        />
      </div>
      {error && (
        <p id="delete-account-error" role="alert" className="text-sm text-red-400">
          {error}
        </p>
      )}
      <button
        type="submit"
        disabled={!matches || busy}
        className="w-full bg-red-600 hover:bg-red-500 disabled:opacity-50 text-white font-orbitron font-bold py-2 rounded uppercase tracking-widest text-xs"
      >
        {busy ? "Deleting..." : "Delete My Account"}
      </button>
    </form>
  );
};

export default DeleteAccountSettings;
