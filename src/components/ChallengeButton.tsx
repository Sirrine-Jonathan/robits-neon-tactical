import React, { useId, useState } from "react";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { track } from "../analytics";
import { useAuth } from "../contexts/AuthContext";
import type { BattleState } from "../types";
import type { ChallengeKind, ChallengeSource } from "../game/challenge";
import {
  challengeUrl,
  createChallenge,
  storePendingChallengeBattle,
} from "../services/challenge";

/**
 * "Challenge someone" on the results screen, beside Play again.
 * Creates the challenge link, then offers copy + native share.
 * Guests finishing an arcade game are routed through login and
 * returned to the finished board so the challenge can be created
 * under their account.
 */
export default function ChallengeButton({
  kind,
  battle,
  gameId,
  source = "results",
  reshared = false,
  className = "",
}: {
  kind: ChallengeKind;
  battle?: BattleState;
  gameId?: string | number;
  source?: ChallengeSource;
  /** This match itself came from a challenge link. */
  reshared?: boolean;
  className?: string;
}) {
  const { isAuthenticated } = useAuth();
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const [url, setUrl] = useState<string | null>(null);
  const [status, setStatus] = useState("");
  const urlInputId = useId();

  const copyLink = async (link: string, method: "copy" | "share") => {
    track("challenge_link_copied", { kind, source, method });
    if (reshared) track("challenge_reshared", { kind, source, method });
    try {
      await navigator.clipboard.writeText(link);
      setStatus("Challenge link copied.");
      toast.success("Challenge link copied");
    } catch {
      setStatus(`Challenge link: ${link}`);
      toast.info(link);
    }
  };

  const onCreate = async () => {
    if (busy) return;
    if (!isAuthenticated) {
      if (battle) storePendingChallengeBattle(battle);
      navigate(`/login?next=${encodeURIComponent("/arcade?pendingChallenge=1")}`);
      return;
    }
    setBusy(true);
    try {
      const result = await createChallenge({ kind, source, battle, gameId });
      const link = challengeUrl(result.challenge.id);
      setUrl(link);
      track("challenge_created", {
        kind,
        source,
        target_score: result.challenge.snapshot.targetScore,
        turns: result.challenge.snapshot.turns,
      });
      setStatus("Challenge link ready. Copy it or share it.");
    } catch (e: any) {
      toast.error(e.message || "Could not create a challenge link.");
      setStatus(e.message || "Could not create a challenge link.");
    } finally {
      setBusy(false);
    }
  };

  const onShare = async () => {
    if (!url) return;
    const shareData = {
      title: "Robits challenge",
      text: "Beat my Robits score.",
      url,
    };
    if (typeof navigator !== "undefined" && "share" in navigator) {
      try {
        await navigator.share(shareData);
        track("challenge_link_copied", { kind, source, method: "native_share" });
        if (reshared) track("challenge_reshared", { kind, source, method: "native_share" });
        setStatus("Challenge shared.");
        return;
      } catch {
        // Share sheet dismissed or unavailable: fall back to copy.
      }
    }
    await copyLink(url, "share");
  };

  if (!url) {
    return (
      <>
        <button
          type="button"
          onClick={onCreate}
          disabled={busy}
          className={`bg-cyan-500 hover:bg-cyan-400 disabled:opacity-50 text-slate-950 font-orbitron font-black py-2 px-5 rounded-md text-xs uppercase tracking-widest focus-visible:outline focus-visible:outline-2 focus-visible:outline-cyan-300 ${className}`}
        >
          {busy ? "Creating challenge..." : "Challenge someone"}
        </button>
        <span role="status" aria-live="polite" className="sr-only">{status}</span>
      </>
    );
  }

  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      <label className="sr-only" htmlFor={urlInputId}>Challenge link</label>
      <input
        id={urlInputId}
        type="text"
        readOnly
        value={url}
        onFocus={(e) => e.currentTarget.select()}
        className="min-w-0 flex-1 basis-56 rounded-md border border-cyan-400/60 bg-slate-900 px-3 py-2 text-xs text-cyan-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-cyan-300"
      />
      <button
        type="button"
        onClick={() => copyLink(url, "copy")}
        className="bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-orbitron font-black py-2 px-4 rounded-md text-xs uppercase tracking-widest focus-visible:outline focus-visible:outline-2 focus-visible:outline-cyan-300"
      >
        Copy challenge link
      </button>
      <button
        type="button"
        onClick={onShare}
        className="border border-cyan-400 text-cyan-300 hover:bg-cyan-500/10 font-orbitron font-bold py-2 px-4 rounded-md text-xs uppercase tracking-widest focus-visible:outline focus-visible:outline-2 focus-visible:outline-cyan-300"
      >
        Share
      </button>
      <span role="status" aria-live="polite" className="text-xs text-slate-300">
        {status}
      </span>
    </span>
  );
}
