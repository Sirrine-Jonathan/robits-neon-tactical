import React, { useEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router-dom";
import { toast } from "sonner";
import { track } from "../analytics";
import { useAuth } from "../contexts/AuthContext";
import { isAccountLocked } from "../services/accountUnlock";
import {
  challengeAltText,
  challengeRecipientState,
  normalizeChallengeSource,
  type ChallengeRecordView,
} from "../game/challenge";
import {
  acceptChallenge,
  challengeUrl,
  fetchChallenge,
  storeChallengeBattle,
} from "../services/challenge";
import { BoardGrid } from "./game/GameBoard";
import BoardSummary from "./BoardSummary";
import PlayerTags from "./PlayerTags";
import Nav from "./Nav";

/**
 * Challenge landing page (/challenge/<id>): who challenged you, the
 * final board through the real BoardGrid renderer, the score to
 * beat, and one accept action routed by recipient state, reusing
 * the invite-link return flow (login/register/unlock all return to
 * this same challenge).
 */
export default function ChallengePage() {
  const { challengeId = "" } = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  const { isAuthenticated, user } = useAuth();
  const [challenge, setChallenge] = useState<ChallengeRecordView | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const viewedRef = useRef<string | null>(null);

  const querySource = new URLSearchParams(location.search).get("source");
  const source = normalizeChallengeSource(querySource ?? challenge?.source);

  useEffect(() => {
    let cancelled = false;
    setChallenge(null);
    setLoadError(null);
    fetchChallenge(challengeId)
      .then((data) => {
        if (!cancelled) setChallenge(data.challenge);
      })
      .catch((e: any) => {
        if (!cancelled) setLoadError(e.message || "That challenge link was not found.");
      });
    return () => {
      cancelled = true;
    };
  }, [challengeId, isAuthenticated]);

  const locked = isAccountLocked(user);
  const state = loadError
    ? "not_found"
    : challenge
      ? challengeRecipientState(challenge, { authenticated: isAuthenticated, locked })
      : null;

  useEffect(() => {
    if (!challenge || !state) return;
    const key = `${challenge.id}:${state}`;
    if (viewedRef.current === key) return;
    viewedRef.current = key;
    track("challenge_viewed", { kind: challenge.kind, source, state });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [challenge?.id, state]);

  const onAccept = async () => {
    if (!challenge || busy) return;
    setBusy(true);
    try {
      const result = await acceptChallenge(challenge.id);
      if (state === "ready_arcade" || state === "ready_multiplayer") {
        track("challenge_accepted", { kind: challenge.kind, source });
      }
      if (challenge.kind === "arcade" && result.battle) {
        storeChallengeBattle({
          challengeId: challenge.id,
          battle: result.battle,
          targetScore: result.targetScore,
          challengerName: result.challengerName,
          source,
        });
        track("challenge_match_started", {
          kind: challenge.kind,
          source,
          target_score: result.targetScore,
        });
        navigate(`/arcade?challenge=${challenge.id}`);
      } else if (result.path) {
        navigate(result.path);
      }
    } catch (e: any) {
      if (e.data?.code === "account_locked" && e.data?.unlockUrl) {
        navigate(e.data.unlockUrl);
        return;
      }
      if (e.data?.challenge) setChallenge(e.data.challenge);
      toast.error(e.message || "Could not accept this challenge.");
    } finally {
      setBusy(false);
    }
  };

  const copyOwnLink = async () => {
    if (!challenge) return;
    try {
      await navigator.clipboard.writeText(challengeUrl(challenge.id));
      track("challenge_link_copied", { kind: challenge.kind, source, method: "copy" });
      toast.success("Challenge link copied");
    } catch {
      toast.info(challengeUrl(challenge.id));
    }
  };

  const returnTo = encodeURIComponent(`/challenge/${challengeId}`);
  const snapshot = challenge?.snapshot;

  return (
    <div className="min-h-full overflow-y-auto bg-[#020617] text-slate-100 font-rajdhani p-4 md:p-8 flex flex-col items-center">
      <Nav />
      <main className="w-full max-w-3xl space-y-6" aria-labelledby="challenge-heading">
        {!challenge && !loadError && (
          <p role="status" className="text-slate-300 uppercase tracking-widest">
            Loading challenge...
          </p>
        )}

        {loadError && (
          <section className="rounded-2xl border border-slate-700 bg-slate-900 p-6 space-y-4">
            <h1 id="challenge-heading" className="text-3xl font-orbitron font-black text-slate-100">
              Challenge not found
            </h1>
            <p className="text-slate-300">
              That challenge link does not match a challenge. It may have been
              copied incompletely.
            </p>
            <div className="flex flex-wrap gap-3">
              <Link to="/arcade?forceNew=true" className="bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-orbitron font-black py-3 px-6 rounded-sm">
                Play arcade
              </Link>
              <Link to="/" className="border border-slate-600 hover:border-cyan-400 text-slate-200 font-orbitron font-bold py-3 px-6 rounded-sm">
                Robits home
              </Link>
            </div>
          </section>
        )}

        {challenge && snapshot && (
          <>
            <section className="space-y-3 text-center">
              <p className="text-cyan-300 font-black uppercase tracking-widest text-sm">
                {challenge.kind === "arcade" ? "Arcade challenge" : "Multiplayer challenge"}
              </p>
              <h1 id="challenge-heading" className="text-3xl md:text-4xl font-orbitron font-black">
                {snapshot.challengerName}
                {snapshot.challengerIsBot ? " (bot)" : ""} challenges you
              </h1>
              <p role="status" className="text-slate-300">
                {challenge.kind === "arcade"
                  ? `Beat ${snapshot.targetScore} coins on the same board setup. ${snapshot.winnerName} won the original game in ${snapshot.turns} turns.`
                  : `${snapshot.winnerName} won the original game in ${snapshot.turns} turns. Accept to take the open seat against ${snapshot.challengerName}.`}
              </p>
              <p className="text-slate-400 text-sm">{snapshot.setupLine}</p>
              <p className="text-slate-500 text-xs uppercase tracking-widest">
                Challenge expires {new Date(challenge.expiresAt).toLocaleDateString()}
              </p>
            </section>

            <section aria-label="Final board from the original game" className="space-y-3">
              <BoardGrid
                battle={snapshot.battle}
                isViewerPlayer={false}
                ariaLabel={challengeAltText(challenge)}
                className="relative grid gap-0.5 w-[min(100%,70dvh)] max-w-[560px] aspect-square mx-auto"
              />
              <BoardSummary battle={snapshot.battle} />
            </section>

            <section aria-labelledby="challenge-standings" className="rounded-2xl border border-slate-800 bg-slate-900 p-5 space-y-3">
              <h2 id="challenge-standings" className="font-orbitron font-black uppercase tracking-widest text-slate-200">
                Final standings
              </h2>
              <ol className="space-y-1">
                {snapshot.standings.map((standing, i) => (
                  <li
                    key={`${standing.name}-${i}`}
                    className="flex items-center justify-between gap-2 bg-slate-950 px-3 py-2 rounded border border-slate-800"
                  >
                    <span className="inline-flex items-center gap-1.5 font-bold text-slate-200">
                      {i + 1}. {standing.name}
                      <PlayerTags isBot={standing.isBot} name={standing.name} />
                      {standing.isChallenger ? (
                        <span className="text-[10px] font-black uppercase tracking-widest text-cyan-300">
                          Challenger
                        </span>
                      ) : null}
                    </span>
                    <span className="text-cyan-300 font-bold">{standing.coins} coin{standing.coins === 1 ? "" : "s"}</span>
                  </li>
                ))}
              </ol>
              {challenge.kind === "arcade" && (
                <p className="text-slate-300">
                  Target to beat:{" "}
                  <strong className="text-cyan-300">{snapshot.targetScore} coins</strong>,
                  set by {snapshot.challengerName}.
                </p>
              )}
            </section>

            <section aria-label="Challenge actions" className="rounded-2xl border border-fuchsia-500/40 bg-fuchsia-500/10 p-6 space-y-4">
              {(state === "ready_arcade" || state === "ready_multiplayer") && (
                <>
                  <button
                    type="button"
                    onClick={onAccept}
                    disabled={busy}
                    className="w-full bg-cyan-500 hover:bg-cyan-400 disabled:opacity-50 text-slate-950 font-orbitron font-black py-4 px-8 rounded-sm uppercase tracking-widest focus-visible:outline focus-visible:outline-2 focus-visible:outline-cyan-300"
                  >
                    {busy
                      ? "Accepting..."
                      : challenge.kind === "arcade"
                        ? `Accept: beat ${snapshot.targetScore} coins`
                        : "Accept challenge"}
                  </button>
                  <p className="text-slate-300 text-sm">
                    {challenge.kind === "arcade"
                      ? "Same board, hazards, specials, card hand size, and bot personalities as the original game. Everyone is dealt a fresh card hand. Bots are labeled BOT."
                      : "You will join the waiting game with the challenger seated and a fresh card hand. Bots filling other seats are labeled BOT."}
                  </p>
                </>
              )}

              {state === "login_required" && (
                <>
                  <p role="status" className="text-slate-200">
                    Log in or create an account to accept. You will come straight
                    back to this challenge.
                  </p>
                  <div className="flex flex-wrap gap-3">
                    <Link
                      to={`/login?next=${returnTo}`}
                      className="bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-orbitron font-black py-3 px-6 rounded-sm uppercase tracking-widest"
                    >
                      Log in
                    </Link>
                    <Link
                      to={`/register?next=${returnTo}`}
                      className="border border-cyan-400 text-cyan-300 hover:bg-cyan-500/10 font-orbitron font-bold py-3 px-6 rounded-sm uppercase tracking-widest"
                    >
                      Create account
                    </Link>
                  </div>
                </>
              )}

              {state === "unlock_required" && (
                <>
                  <p role="status" className="text-slate-200">
                    This is a multiplayer challenge, and multiplayer needs an
                    unlocked account. Unlocking returns you to this challenge.
                  </p>
                  <div className="flex flex-wrap gap-3">
                    <Link
                      to={`/unlock?next=${returnTo}`}
                      className="bg-fuchsia-500 hover:bg-fuchsia-400 text-slate-950 font-orbitron font-black py-3 px-6 rounded-sm uppercase tracking-widest"
                    >
                      Unlock multiplayer
                    </Link>
                    <Link
                      to="/arcade?forceNew=true"
                      className="border border-slate-600 hover:border-cyan-400 text-slate-200 font-orbitron font-bold py-3 px-6 rounded-sm uppercase tracking-widest"
                    >
                      Play arcade instead
                    </Link>
                  </div>
                </>
              )}

              {state === "own_challenge" && (
                <>
                  <p role="status" className="text-slate-200">
                    This is your challenge. Send the link to the operator you want
                    to face.
                  </p>
                  <div className="flex flex-wrap gap-3">
                    <button
                      type="button"
                      onClick={copyOwnLink}
                      className="bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-orbitron font-black py-3 px-6 rounded-sm uppercase tracking-widest"
                    >
                      Copy challenge link
                    </button>
                    {challenge.targetGamePublicId && (
                      <Link
                        to={`/game/${challenge.targetGamePublicId}`}
                        className="border border-slate-600 hover:border-cyan-400 text-slate-200 font-orbitron font-bold py-3 px-6 rounded-sm uppercase tracking-widest"
                      >
                        Go to waiting game
                      </Link>
                    )}
                  </div>
                </>
              )}

              {state === "accepted_by_you" && (
                <>
                  <p role="status" className="text-slate-200">
                    You already accepted this challenge.
                  </p>
                  {challenge.kind === "multiplayer" ? (
                    <Link
                      to={`/game/${challenge.targetGamePublicId}`}
                      className="inline-block bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-orbitron font-black py-3 px-6 rounded-sm uppercase tracking-widest"
                    >
                      Go to waiting game
                    </Link>
                  ) : (
                    <button
                      type="button"
                      onClick={onAccept}
                      disabled={busy}
                      className="bg-cyan-500 hover:bg-cyan-400 disabled:opacity-50 text-slate-950 font-orbitron font-black py-3 px-6 rounded-sm uppercase tracking-widest"
                    >
                      Play the challenge
                    </button>
                  )}
                </>
              )}

              {(state === "expired" || state === "full" || state === "started") && (
                <>
                  <p role="status" className="text-slate-200">
                    {state === "expired"
                      ? "This challenge has expired, so it can no longer be accepted. The final result above still stands."
                      : state === "started"
                        ? "That game has already started, so the open seat is gone. The final result above still stands."
                        : "That game is full. Another operator took the open seat. The final result above still stands."}
                  </p>
                  <div className="flex flex-wrap gap-3">
                    <Link
                      to="/arcade?forceNew=true"
                      className="bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-orbitron font-black py-3 px-6 rounded-sm uppercase tracking-widest"
                    >
                      Start a fresh game
                    </Link>
                    <Link
                      to="/lobby"
                      className="border border-slate-600 hover:border-cyan-400 text-slate-200 font-orbitron font-bold py-3 px-6 rounded-sm uppercase tracking-widest"
                    >
                      Go to lobby
                    </Link>
                  </div>
                  <p className="text-slate-400 text-sm">
                    Finish a game and use Challenge someone on the results screen
                    to send a fresh challenge of your own.
                  </p>
                </>
              )}
            </section>
          </>
        )}
      </main>
    </div>
  );
}
