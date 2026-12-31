import React, { useCallback, useEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { Lock, Ticket, Unlock } from "lucide-react";
import Nav from "./Nav";
import { useAuth } from "../contexts/AuthContext";
import { syncUserWithBackend } from "../services/authService";
import {
  fetchUnlockStatus,
  redeemInviteCode,
  startUnlockCheckout,
  type UnlockStatus,
} from "../services/accountUnlock";
import {
  INVITE_ONLY_UNLOCK_COPY,
  UNLOCK_COPY,
  shouldShowPaidUnlockCopy,
} from "../accountUnlock";
import { track } from "../analytics";
import { useRolloutFeature } from "../services/rollout";
import { safeUnlockReturnPath } from "../utils/returnTo";

/**
 * Unlock screen: one-time $2.99 Stripe Checkout (not a subscription)
 * or redeeming a single-use invite code issued by the Robits admin.
 * Issuing free codes is admin-only (Admin Dashboard), never here.
 * Arcade mode and the tutorial stay free either way.
 */
const UnlockPage: React.FC = () => {
  const { user, token, setUser } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const checkoutResult = new URLSearchParams(location.search).get("checkout");
  // Challenge/invite links send locked accounts here with ?next= so
  // unlocking returns to the same challenge/match, not a generic
  // lobby. Only validated challenge/game paths are honored, matching
  // the server check that embeds `next` in the Stripe return URLs.
  const nextPath = safeUnlockReturnPath(new URLSearchParams(location.search).get("next"));
  const hasNext = nextPath !== null;
  const paidUnlockOpen = useRolloutFeature("paidUnlock");
  const [status, setStatus] = useState<UnlockStatus | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [code, setCode] = useState("");
  const polls = useRef(0);

  const refresh = useCallback(async () => {
    const next = await fetchUnlockStatus();
    setStatus(next);
    if (next.unlocked && user && user.accountUnlocked !== true) {
      setUser({ ...user, accountUnlocked: true, unlockGateEnabled: next.gateEnabled });
    }
    return next;
  }, [user, setUser]);

  const viewedRef = useRef(false);
  useEffect(() => {
    if (!status || viewedRef.current) return;
    viewedRef.current = true;
    track("unlock_viewed", {
      already_unlocked: !!status.unlocked,
      checkout_configured: status.checkoutConfigured,
      test_mode: status.testMode,
      checkout_result: checkoutResult ?? "none",
    });
    if (checkoutResult === "success" || checkoutResult === "cancelled") {
      track("unlock_checkout_returned", { result: checkoutResult });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status]);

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

  // Once unlocked (webhook grant confirmed after Checkout, invite
  // redeemed, or already unlocked on arrival), continue straight to
  // the validated challenge/invite destination instead of stranding
  // the player on this page behind a manual Continue click.
  const continuedRef = useRef(false);
  useEffect(() => {
    if (!status?.unlocked || !nextPath || continuedRef.current) return;
    continuedRef.current = true;
    navigate(nextPath, { replace: true });
  }, [status?.unlocked, nextPath, navigate]);

  const onCheckout = async () => {
    setBusy(true);
    setError(null);
    try {
      track("unlock_checkout_started", { test_mode: !!status?.testMode });
      const result = await startUnlockCheckout(nextPath);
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
      track("invite_redeemed", { source: "unlock_page" });
      setCode("");
      await refresh();
      setNotice("Invite code applied. Multiplayer, friends, and customization are unlocked.");
    } catch (err: any) {
      track("invite_redeem_failed", { source: "unlock_page" });
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };


  const unlocked = status?.unlocked;
  // Price copy only when BOTH the gate and the paid-unlock stage
  // are open (same rule as Register/Profile/GameManager): stage 2
  // with the gate off must not advertise a price checkout rejects.
  const showPaidUnlockCopy = shouldShowPaidUnlockCopy({
    gateEnabled: !!status?.gateEnabled,
    paidUnlockOpen,
  });

  return (
    <div className="min-h-screen bg-[#020617] text-slate-100 font-rajdhani p-4 md:p-8 flex flex-col items-center">
      <Nav />
      <main className="w-full max-w-2xl space-y-6">
        <section className="rounded-2xl border border-fuchsia-500/40 bg-fuchsia-500/10 p-6 space-y-4" aria-labelledby="unlock-heading">
          <h1 id="unlock-heading" className="text-3xl font-orbitron font-black text-fuchsia-300 uppercase tracking-wide flex items-center gap-3">
            {unlocked ? <Unlock aria-hidden="true" /> : <Lock aria-hidden="true" />}
            {unlocked ? "Account unlocked" : showPaidUnlockCopy ? UNLOCK_COPY.headline : INVITE_ONLY_UNLOCK_COPY.headline}
          </h1>
          <p className="text-slate-200">{showPaidUnlockCopy ? UNLOCK_COPY.body : INVITE_ONLY_UNLOCK_COPY.body}</p>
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
              <button onClick={() => navigate(nextPath ?? "/lobby")} className="bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-orbitron font-black py-3 px-6 rounded-sm">
                {hasNext ? "CONTINUE" : "GO TO LOBBY"}
              </button>
              <Link to="/arcade" className="border border-slate-600 hover:border-cyan-400 text-slate-200 font-orbitron font-bold py-3 px-6 rounded-sm">
                PLAY ARCADE
              </Link>
            </div>
          ) : (
            <>
              <button
                onClick={onCheckout}
                disabled={busy || !status.checkoutConfigured || !showPaidUnlockCopy}
                className="w-full bg-fuchsia-500 hover:bg-fuchsia-400 disabled:opacity-50 text-slate-950 font-orbitron font-black py-4 px-8 rounded-sm"
              >
                {!showPaidUnlockCopy
                  ? "PAID UNLOCK NOT OPEN YET"
                  : status.checkoutConfigured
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
                  Have an invite code?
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

      </main>
    </div>
  );
};

export default UnlockPage;
