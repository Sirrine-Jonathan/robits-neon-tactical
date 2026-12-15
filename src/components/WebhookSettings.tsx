import React, { useEffect, useState } from "react";
import { Link } from "react-router-dom";

const EVENTS = [
  ["turn_ready", "Turn ready"], ["invite", "Game invite"], ["game_start", "Game starts"],
  ["game_end", "Game ends"], ["friend_added", "Friend added"], ["deadline_reminder", "Deadline in ~1 hour"],
] as const;

/** Webhook configuration card for profile Settings. */
const WebhookSettings: React.FC<{ token: string | null }> = ({ token }) => {
  const [url, setUrl] = useState("");
  const [events, setEvents] = useState<string[]>(EVENTS.map(([e]) => e));
  const [enabled, setEnabled] = useState(true);
  const [secret, setSecret] = useState<string | null>(null);
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);

  const call = async (init: RequestInit = {}) => {
    const res = await fetch("/.netlify/functions/webhooks", {
      ...init, headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.message || `Request failed (${res.status})`);
    return data;
  };

  useEffect(() => {
    if (!token) return;
    call().then((d) => {
      if (d.webhook) { setUrl(d.webhook.url); setEvents(d.webhook.events); setEnabled(d.webhook.enabled); }
    }).catch(() => { /* not configured yet */ });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  const act = async (fn: () => Promise<string>) => {
    setBusy(true); setStatus("");
    try { setStatus(await fn()); } catch (e: any) { setStatus(e.message); } finally { setBusy(false); }
  };

  return (
    <section aria-labelledby="webhook-heading" className="bg-slate-900 border border-slate-800 p-4 rounded-xl space-y-3">
      <h3 id="webhook-heading" className="font-orbitron font-bold text-cyan-400">WEBHOOK</h3>
      <p className="text-sm text-slate-400">
        POST signed JSON to your server on game events, for bots and automations.
        See <Link className="text-cyan-400 underline" to="/developers">developer docs</Link> and{" "}
        <a className="text-cyan-400 underline" href="/llms.txt">/llms.txt</a>.
      </p>
      <label className="block text-sm text-slate-300">
        Webhook URL (https)
        <input value={url} onChange={(e) => setUrl(e.target.value)} type="url" placeholder="https://example.com/robits-hook"
          className="mt-1 w-full rounded bg-slate-950 border border-slate-700 px-3 py-2 text-slate-100" />
      </label>
      <fieldset className="space-y-1">
        <legend className="text-sm text-slate-300">Events</legend>
        {EVENTS.map(([value, label]) => (
          <label key={value} className="flex items-center gap-2 text-sm text-slate-300">
            <input type="checkbox" checked={events.includes(value)}
              onChange={(e) => setEvents(e.target.checked ? [...events, value] : events.filter((x) => x !== value))} />
            {label}
          </label>
        ))}
      </fieldset>
      <label className="flex items-center gap-2 text-sm text-slate-300">
        <input type="checkbox" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} /> Enabled
      </label>
      {secret && (
        <p className="text-sm text-amber-300 break-all" role="status">
          Signing secret (shown once, store it now): <code>{secret}</code>
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <button disabled={busy || !url} className="px-4 py-2 rounded bg-cyan-600 hover:bg-cyan-500 text-white font-bold disabled:opacity-50"
          onClick={() => act(async () => {
            const d = await call({ method: "POST", body: JSON.stringify({ url, events, enabled }) });
            if (d.webhook?.secret && !d.webhook.secret.includes("•")) setSecret(d.webhook.secret);
            return "Webhook saved.";
          })}>Save webhook</button>
        <button disabled={busy || !url} className="px-4 py-2 rounded bg-slate-800 hover:bg-slate-700 text-slate-100 font-bold disabled:opacity-50"
          onClick={() => act(async () => (await call({ method: "POST", body: JSON.stringify({ test: true }) })).message)}>Send test ping</button>
        <button disabled={busy} className="px-4 py-2 rounded bg-slate-800 hover:bg-red-900 text-slate-100 font-bold disabled:opacity-50"
          onClick={() => act(async () => { await call({ method: "DELETE" }); setUrl(""); setSecret(null); return "Webhook deleted."; })}>Delete</button>
      </div>
      {status && <p className="text-sm text-slate-300" role="status" aria-live="polite">{status}</p>}
    </section>
  );
};
export default WebhookSettings;
