import React, { useCallback, useEffect, useState } from "react";
import { Check, Copy, Ticket } from "lucide-react";
import { toast } from "sonner";
import { fetchUnlockStatus, issueInviteCodes, type InviteSummary } from "../../services/accountUnlock";
import { inviteLinkForCode } from "../../accountUnlock";

/**
 * Admin-only free-account invite links. Server enforces Enirrisky on
 * issue-invites; this panel only renders inside the admin dashboard.
 * Codes are single-use, shown once when issued (hashes stored), and
 * the admin can issue more batches anytime.
 */
const AdminInviteCodes: React.FC = () => {
  const [count, setCount] = useState(5);
  const [busy, setBusy] = useState(false);
  const [codes, setCodes] = useState<string[]>([]);
  const [summary, setSummary] = useState<InviteSummary | null>(null);
  const [copied, setCopied] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    const status = await fetchUnlockStatus();
    setSummary(status.invites);
  }, []);

  useEffect(() => { refresh().catch(() => {}); }, [refresh]);

  const issue = async () => {
    setBusy(true);
    try {
      const result = await issueInviteCodes(count);
      setCodes(result.codes);
      setSummary(result.invites);
      toast.success(`Issued ${result.codes.length} invite link${result.codes.length === 1 ? "" : "s"}. Copy them now; they are shown once.`);
    } catch (e: any) {
      toast.error(e.message || "Could not issue invite codes.");
    } finally { setBusy(false); }
  };

  const copy = async (text: string, key: string) => {
    try { await navigator.clipboard.writeText(text); setCopied(key); setTimeout(() => setCopied(null), 2000); }
    catch { toast.error("Copy failed. Select the link text manually."); }
  };

  const links = codes.map((c) => inviteLinkForCode(c, window.location.origin));
  const redeemed = summary?.codes.filter((c) => c.redeemedAt).length ?? 0;

  return (
    <section className="p-6 space-y-4" aria-labelledby="admin-invites-heading">
      <h2 id="admin-invites-heading" className="text-xl font-orbitron font-black text-cyan-300 uppercase tracking-wide flex items-center gap-2">
        <Ticket aria-hidden="true" /> Free account invite links
      </h2>
      <p className="text-slate-300 max-w-2xl">
        Only you can give away free accounts. Each link is single-use and unlocks one
        new account. Links are shown once when issued, so copy them before leaving.
        You can issue more batches anytime.
        {summary && <> Issued so far: {summary.issued} ({redeemed} redeemed).</>}
      </p>
      <div className="flex flex-wrap items-end gap-3">
        <label className="text-sm font-bold uppercase tracking-widest text-slate-300">
          Batch size
          <select
            value={count}
            onChange={(e) => setCount(Number(e.target.value))}
            className="mt-1 block rounded-md border border-slate-700 bg-slate-800 p-3 text-slate-100"
          >
            {[1, 5, 10, 25, 50].map((n) => <option key={n} value={n}>{n}</option>)}
          </select>
        </label>
        <button
          onClick={issue}
          disabled={busy}
          className="bg-cyan-500 hover:bg-cyan-400 disabled:opacity-50 text-slate-950 font-orbitron font-black py-3 px-6 rounded-sm"
        >
          {busy ? "ISSUING..." : codes.length ? "ISSUE ANOTHER BATCH" : "ISSUE INVITE LINKS"}
        </button>
        {links.length > 1 && (
          <button
            onClick={() => copy(links.join("\n"), "all")}
            className="border border-slate-600 hover:border-cyan-400 text-slate-200 font-orbitron font-bold py-3 px-5 rounded-sm flex items-center gap-2"
          >
            {copied === "all" ? <Check size={16} aria-hidden="true" /> : <Copy size={16} aria-hidden="true" />}
            {copied === "all" ? "COPIED ALL" : "COPY ALL LINKS"}
          </button>
        )}
      </div>
      {links.length > 0 && (
        <ul className="space-y-2">
          {codes.map((code, i) => (
            <li key={code} className="flex items-center gap-2 rounded-lg border border-slate-700 bg-slate-950/60 p-3">
              <code className="flex-1 min-w-0 break-all text-sm text-cyan-200">{links[i]}</code>
              <button
                onClick={() => copy(links[i], code)}
                aria-label={`Copy invite link ending ${code.slice(-4)}`}
                className="shrink-0 rounded border border-slate-600 px-3 py-2 text-xs font-bold uppercase tracking-widest hover:border-cyan-400 flex items-center gap-1"
              >
                {copied === code ? <Check size={14} aria-hidden="true" /> : <Copy size={14} aria-hidden="true" />}
                {copied === code ? "Copied" : "Copy"}
              </button>
            </li>
          ))}
        </ul>
      )}
      {summary && summary.codes.length > 0 && (
        <ul className="text-sm text-slate-400 space-y-1">
          {summary.codes.map((c, i) => (
            <li key={`${c.last4}-${i}`}>
              Code ending {c.last4}: {c.redeemedAt ? `redeemed ${new Date(c.redeemedAt).toLocaleDateString()}` : "not redeemed yet"}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
};

export default AdminInviteCodes;
