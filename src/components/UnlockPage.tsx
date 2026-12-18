import React, { useCallback, useEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { Check, Copy, Lock, Ticket, Unlock } from "lucide-react";
import Nav from "./Nav";
import { useAuth } from "../contexts/AuthContext";
import { syncUserWithBackend } from "../services/authService";
import {
  fetchUnlockStatus,
  issueInviteCodes,
  redeemInviteCode,
  startUnlockCheckout,
  type UnlockStatus,
} from "../services/accountUnlock";
import { UNLOCK_COPY, inviteLinkForCode } from "../accountUnlock";

/**
 * Unlock screen: one-time $1.99 Stripe Checkout (not a subscription),
 * single-use friend invite code redemption, and — once unlocked —
 * issuing this account's pool of friend invite links. Arcade mode and
 * the tutorial stay free either way.
 */
const UnlockPage: React.FC = () => {
  const { user, token, setUser } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const checkoutResult = new URLSearchParams(location.search).get("checkout");
  const [status, setStatus] = useState<UnlockStatus | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [code, setCode] = useState("");
  const [issuedCodes, setIssuedCodes] = useState<string[]>([]);
  const [copied, setCopied] = useState<string | null>(null);
  const polls = useRef(0);

  const refresh = useCallback(async () => {
    const next = await fetchUnlockStatus();
    setStatus(next);
    if (next.unlocked && user && user.accountUnlocked !== true) {
      setUser({ ...user, accountUnlocked: true, unlockGateEnabled: next.gateEnabled });
    }
    return next;
  }, [user, setUser]);

  useEffect(() => {
    refresh().catch((e) => setError(e.message));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Back from Stripe Checkout: entitlement flips via webhook, which can
  // land a few seconds after the redirect, so poll briefly.
  useEffect(() => {
    if (checkoutResult !== "success" || status?.unlocked) return;
    if (polls.current >= 10) {
      setNotice("Payment received. If multiplayer is still locked in a minute, reload this page.");
      return;
    }
    const timer = setTimeout(() => {
      polls.current += 1;
      refresh().catch(() => {});
      if (token) {
        syncUserWithBackend(token)
          .then((data) => data?.user && setUser(data.user))
          .catch(() => {});
      }
    }, 2000);
    return () => clearTimeout(timer);
  }, [checkoutResult, status?.unlocked, refresh, token, setUser]);

  const onCheckout = async () => {
    setBusy(true);
    setError(null);
    try {
      const result = await startUnlockCheckout();
      if (result.alreadyUnlocked) {
        await refresh();
        setNotice("This account is already unlocked.");
      } else if (result.url) {
        window.location.assign(result.url);
        return;
      }
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  const onRedeem = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await redeemInviteCode(code);
      setCode("");
      await refresh();
      setNotice("Invite code applied. Multiplayer, friends, and customization are unlocked.");
    } catch (err: any) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const onIssue = async () => {
    setBusy(true);
    setError(null);
    try {
      const result = await issueInviteCodes();
      setIssuedCodes(result.codes);
      await refresh();
      if (result.codes.length === 0) {
        setNotice("All of your invite codes have already been issued. Codes are shown once, when issued, so share the links you saved.");
      }
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  const copyLink = async (inviteCode: string) => {
    const link = inviteLinkForCode(inviteCode, window.location.origin);
    try {
      await navigator.clipboard.writeText(link);
      setCopied(inviteCode);
    } catch {
      setNotice(link);
    }
  };

  const unlocked = status?.unlocked;

  return (
    <div className="min-h-screen bg-[#020617] text-slate-100 font-rajdhani p-4 md:p-8 flex flex-col items-center">
      <Nav />
      <main className="w-full max-w-2xl space-y-6">
        <section className="rounded-2xl border border-fuchsia-500/40 bg-fuchsia-500/10 p-6 space-y-4" aria-labelledby="unlock-heading">
          <h1 id="unlock-heading" className="text-3xl font-orbitron font-black text-fuchsia-300 uppercase tracking-wide flex items-center gap-3">
            {unlocked ? <Unlock aria-hidden="true" /> : <Lock aria-hidden="true" />}
            {unlocked ? "Account unlocked" : UNLOCK_COPY.headline}
          </h1>
          <p className="text-slate-200">{UNLOCK_COPY.body}</p>
          {status?.testMode && (
            <p className="text-amber-300 text-sm font-bold uppercase tracking-widest">
              Test mode: use a Stripe test card, no real charge.
            </p>
          )}
          {checkoutResult === "cancelled" && !unlocked && (
            <p role="status" className="text-slate-300">Checkout cancelled. Nothing was charged, and arcade mode is still free.</p>
          )}
          {checkoutResult === "success" && !unlocked && (
            <p role="status" className="text-cyan-300">Payment received, confirming your unlock...</p>
          )}
          {error && <p role="alert" className="text-red-400">{error}</p>}
          {notice && <p role="status" className="text-cyan-300">{notice}</p>}

          {!status ? (
            <p className="text-slate-400">Checking your account...</p>
          ) : unlocked ? (
            <div className="flex flex-wrap gap-3">
              <button onClick={() => navigate("/lobby")} className="bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-orbitron font-black py-3 px-6 rounded-sm">
                GO TO LOBBY
              </button>
              <Link to="/arcade" className="border border-slate-600 hover:border-cyan-400 text-slate-200 font-orbitron font-bold py-3 px-6 rounded-sm">
                PLAY ARCADE
              </Link>
            </div>
          ) : (
            <>
              <button
                onClick={onCheckout}
                disabled={busy || !status.checkoutConfigured}
                className="w-full bg-fuchsia-500 hover:bg-fuchsia-400 disabled:opacity-50 text-slate-950 font-orbitron font-black py-4 px-8 rounded-sm"
              >
                {status.checkoutConfigured
                  ? `UNLOCK FOR ${status.priceLabel} ONE TIME`
                  : "CHECKOUT NOT CONFIGURED ON THIS DEPLOY YET"}
              </button>
              <p className="text-sm text-slate-400">
                By purchasing you agree to the{' '}
                <Link to="/terms" className="text-cyan-400 underline underline-offset-4">Terms of Service</Link>{' '}
                and <Link to="/refunds" className="text-cyan-400 underline underline-offset-4">Refund Policy</Link>.
              </p>
              <form onSubmit={onRedeem} className="space-y-2">
                <label htmlFor="invite-code" className="block text-sm font-bold uppercase tracking-widest text-slate-300">
                  Have a friend invite code?
                </label>
                <div className="flex gap-2">
                  <input
                    id="invite-code"
                    value={code}
                    onChange={(e) => setCode(e.target.value)}
                    placeholder="ROBIT-XXXX-XXXX-XXXX"
                    autoComplete="off"
                    className="flex-1 min-w-0 rounded-md border border-slate-700 bg-slate-800 p-3 text-slate-100 uppercase"
                  />
                  <button type="submit" disabled={busy || !code.trim()} className="border border-cyan-500 text-cyan-300 hover:bg-cyan-500/10 disabled:opacity-50 font-orbitron font-bold px-5 rounded-sm flex items-center gap-2">
                    <Ticket size={16} aria-hidden="true" /> REDEEM
                  </button>
                </div>
              </form>
              <p className="text-sm text-slate-400">
                Not ready? <Link to="/arcade" className="text-cyan-400 underline underline-offset-4">Arcade mode and the tutorial are free</Link> with this account.
              </p>
            </>
          )}
        </section>

        {status?.unlocked && status.invites && (
          <section className="rounded-2xl border border-slate-800 bg-slate-900/60 p-6 space-y-4" aria-labelledby="invites-heading">
            <h2 id="invites-heading" className="text-xl font-orbitron font-black text-cyan-300 uppercase tracking-wide">
              Invite friends free
            </h2>
            <p className="text-slate-300">
              You can issue {status.invites.poolSize} single-use invite codes. Each link unlocks one
              friend's account at no charge and cannot be reused. Codes are shown once, when issued,
              so copy the links before leaving this page. Issued so far: {status.invites.issued} of {status.invites.poolSize}.
            </p>
            {issuedCodes.length > 0 && (
              <ul className="space-y-2">
                {issuedCodes.map((inviteCode) => (
                  <li key={inviteCode} className="flex items-center gap-2 rounded-lg border border-slate-700 bg-slate-950/60 p-3">
                    <code className="flex-1 min-w-0 break-all text-sm text-cyan-200">
                      {inviteLinkForCode(inviteCode, window.location.origin)}
                    </code>
                    <button
                      onClick={() => copyLink(inviteCode)}
                      aria-label={`Copy invite link ending ${inviteCode.slice(-4)}`}
                      className="shrink-0 rounded border border-slate-600 px-3 py-2 text-xs font-bold uppercase tracking-widest hover:border-cyan-400"
                    >
                      {copied === inviteCode ? <Check size={14} aria-hidden="true" /> : <Copy size={14} aria-hidden="true" />}
                      {copied === inviteCode ? " Copied" : " Copy"}
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {status.invites.codes.length > 0 && (
              <ul className="text-sm text-slate-400 space-y-1">
                {status.invites.codes.map((c, i) => (
                  <li key={`${c.last4}-${i}`}>
                    Code ending {c.last4}: {c.redeemedAt ? `redeemed ${new Date(c.redeemedAt).toLocaleDateString()}` : "not redeemed yet"}
                  </li>
                ))}
              </ul>
            )}
            <button
              onClick={onIssue}
              disabled={busy || status.invites.issued >= status.invites.poolSize}
              className="bg-cyan-500 hover:bg-cyan-400 disabled:opacity-50 text-slate-950 font-orbitron font-black py-3 px-6 rounded-sm"
            >
              {status.invites.issued >= status.invites.poolSize ? "ALL INVITE CODES ISSUED" : "ISSUE MY INVITE CODES"}
            </button>
          </section>
        )}
      </main>
    </div>
  );
};

export default UnlockPage;
