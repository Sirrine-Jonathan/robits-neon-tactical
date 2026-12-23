import React, { useCallback, useEffect, useState } from "react";
import { KeyRound } from "lucide-react";
import { toast } from "sonner";
import { API_BASE_URL } from "../game/utils";

interface ApiToken {
  id: string;
  name: string;
  scopes: string[];
  expiresAt: string | null;
  lastUsedAt: string | null;
  createdAt: string;
  revokedAt: string | null;
}

const SCOPES = [
  { id: "read", label: "Read", hint: "List games, game state, notifications, search" },
  { id: "play", label: "Play", hint: "Create/join/start games, submit moves, play again" },
  { id: "social", label: "Social", hint: "Add friends, invite players" },
] as const;

/**
 * Personal API tokens for headless bots. The plaintext token is
 * shown once at creation; only a hash is stored server-side.
 */
const ApiTokenSettings: React.FC<{ token: string | null }> = ({ token }) => {
  const [tokens, setTokens] = useState<ApiToken[]>([]);
  const [name, setName] = useState("");
  const [scopes, setScopes] = useState<string[]>(["read", "play"]);
  const [expiresInDays, setExpiresInDays] = useState("");
  const [created, setCreated] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const call = useCallback(async (method: string, body?: unknown) => {
    const res = await fetch(`${API_BASE_URL}/api-tokens`, {
      method,
      headers: {
        "Content-Type": "application/json",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.message || `Request failed (${res.status})`);
    return data;
  }, [token]);

  const load = useCallback(async () => {
    try {
      const data = await call("GET");
      setTokens(data.tokens ?? []);
      setError(null);
    } catch (e: any) {
      setError(e.message || "Could not load API tokens.");
    }
  }, [call]);

  useEffect(() => { void load(); }, [load]);

  const create = async () => {
    setBusy(true); setError(null); setCreated(null);
    try {
      const data = await call("POST", {
        name: name.trim(),
        scopes,
        expiresInDays: expiresInDays ? Number(expiresInDays) : undefined,
      });
      setCreated(data.token);
      setName("");
      toast.success("API token created. Copy it now, it is shown once.");
      await load();
    } catch (e: any) {
      setError(e.message || "Could not create API token.");
      toast.error("Could not create API token.");
    } finally { setBusy(false); }
  };

  const revoke = async (id: string, tokenName: string) => {
    setBusy(true); setError(null);
    try {
      await call("DELETE", { id });
      toast.success(`Token "${tokenName}" revoked.`);
      await load();
    } catch (e: any) {
      setError(e.message || "Could not revoke token.");
    } finally { setBusy(false); }
  };

  const toggleScope = (id: string, on: boolean) =>
    setScopes((prev) => (on ? [...new Set([...prev, id])] : prev.filter((s) => s !== id)));

  return (
    <section aria-labelledby="api-tokens-heading" className="space-y-3">
      <h2 id="api-tokens-heading" className="text-sm font-black text-slate-300 uppercase tracking-widest flex items-center gap-2">
        <KeyRound size={14} className="text-cyan-500" aria-hidden="true" /> API Tokens (headless bots)
      </h2>
      <p className="text-sm text-slate-400">
        Create a personal token for a bot or script. Use it as{" "}
        <code>Authorization: Bearer robits_pat_...</code> on <code>/api/*</code>.
        Tokens cannot change your email, password, or username, or manage
        tokens/webhooks.
      </p>
      {error && <p role="alert" className="text-sm text-red-400">{error}</p>}
      {created && (
        <div role="status" className="rounded border border-amber-500/50 bg-amber-500/10 p-3">
          <p className="text-xs font-black uppercase tracking-wider text-amber-300">
            Copy this token now, it is shown once
          </p>
          <code className="mt-1 block break-all text-sm text-amber-100">{created}</code>
          <button
            type="button"
            onClick={() => { void navigator.clipboard?.writeText(created); toast.success("Token copied."); }}
            className="mt-2 rounded bg-amber-400 px-3 py-1 text-xs font-black uppercase tracking-wider text-slate-950"
          >
            Copy token
          </button>
        </div>
      )}
      <div className="space-y-2">
        <label className="block text-xs font-bold uppercase tracking-wider text-slate-300" htmlFor="api-token-name">
          Token name
        </label>
        <input
          id="api-token-name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="e.g. my-bot"
          className="w-full rounded border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100"
        />
        <fieldset>
          <legend className="text-xs font-bold uppercase tracking-wider text-slate-300">Scopes</legend>
          <div className="mt-1 space-y-1">
            {SCOPES.map((scope) => (
              <label key={scope.id} className="flex min-h-[44px] items-center gap-2 text-sm text-slate-200">
                <input
                  type="checkbox"
                  checked={scopes.includes(scope.id)}
                  onChange={(e) => toggleScope(scope.id, e.target.checked)}
                  className="h-5 w-5 accent-cyan-400"
                />
                <span><strong>{scope.label}</strong> <span className="text-slate-400">{scope.hint}</span></span>
              </label>
            ))}
          </div>
        </fieldset>
        <label className="block text-xs font-bold uppercase tracking-wider text-slate-300" htmlFor="api-token-expiry">
          Expires in days (optional)
        </label>
        <input
          id="api-token-expiry"
          type="number"
          min={1}
          value={expiresInDays}
          onChange={(e) => setExpiresInDays(e.target.value)}
          placeholder="Never"
          className="w-full rounded border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100"
        />
        <button
          type="button"
          onClick={create}
          disabled={busy || !name.trim() || scopes.length === 0}
          className="rounded bg-cyan-500 px-4 py-2 text-xs font-black uppercase tracking-widest text-slate-950 hover:bg-cyan-400 disabled:opacity-50"
        >
          Create token
        </button>
      </div>
      {tokens.length > 0 && (
        <ul className="space-y-2" aria-label="Your API tokens">
          {tokens.map((t) => (
            <li key={t.id} className="flex items-center justify-between gap-3 rounded border border-slate-800 bg-slate-950/50 p-3">
              <div className="min-w-0 text-sm">
                <p className="font-bold text-slate-100">{t.name} {t.revokedAt && <span className="text-red-400">(revoked)</span>}</p>
                <p className="text-xs text-slate-400">
                  Scopes: {t.scopes.join(", ") || "none"} · Created {new Date(t.createdAt).toLocaleDateString()}
                  {t.expiresAt ? ` · Expires ${new Date(t.expiresAt).toLocaleDateString()}` : " · No expiry"}
                  {t.lastUsedAt ? ` · Last used ${new Date(t.lastUsedAt).toLocaleString()}` : " · Never used"}
                </p>
              </div>
              {!t.revokedAt && (
                <button
                  type="button"
                  onClick={() => revoke(t.id, t.name)}
                  disabled={busy}
                  className="shrink-0 rounded bg-slate-800 px-3 py-2 text-xs font-bold uppercase tracking-wider text-red-300 hover:bg-slate-700 disabled:opacity-50"
                >
                  Revoke
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
};

export default ApiTokenSettings;
