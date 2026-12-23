import React from "react";
import type { ArcadeAiStatus } from "../services/webmcpArcade";

const COPY: Record<ArcadeAiStatus, string> = {
  idle: "Invite your browser AI agent (for example Gemini in Chrome, where WebMCP is available) to play one opponent seat. The page cannot summon it directly; you ask it to play.",
  waiting:
    "Waiting for your browser AI agent. Ask it to play this arcade game using the get_arcade_state and submit_arcade_program tools. If it does not answer in time, the regular BOT plays the seat.",
  connected:
    "AI opponent via WebMCP connected. It plays one opponent seat; agent identity is not exposed to the page, so it is not labeled Gemini.",
  fallback:
    "WebMCP is not available in this browser, so the regular BOT plays this seat (BOT fallback).",
  takeover:
    "The AI opponent did not answer in time, so the BOT took over this turn.",
};

/** Explicit-invite card for the WebMCP arcade spike. Status is an
 *  aria-live region so connection, fallback, and takeover are
 *  announced to screen readers. */
export const ArcadeAiInvite: React.FC<{
  status: ArcadeAiStatus;
  onInvite: () => void;
  onCancel: () => void;
}> = ({ status, onInvite, onCancel }) => (
  <section
    aria-labelledby="arcade-ai-invite-heading"
    className="rounded border border-slate-700 bg-slate-900/80 p-3 text-slate-200"
  >
    <h2
      id="arcade-ai-invite-heading"
      className="text-xs font-black uppercase tracking-widest text-cyan-300"
    >
      AI opponent (WebMCP spike)
    </h2>
    <p role="status" aria-live="polite" className="mt-1 text-sm">
      {COPY[status]}
    </p>
    <div className="mt-2 flex gap-2">
      {status === "idle" || status === "fallback" || status === "takeover" ? (
        <button
          type="button"
          onClick={onInvite}
          className="rounded bg-cyan-500 px-3 py-1.5 text-xs font-black uppercase tracking-widest text-slate-950 hover:bg-cyan-400 focus-visible:outline focus-visible:outline-2 focus-visible:outline-cyan-300"
        >
          Invite AI opponent
        </button>
      ) : (
        <button
          type="button"
          onClick={onCancel}
          className="rounded bg-slate-800 px-3 py-1.5 text-xs font-black uppercase tracking-widest text-slate-200 hover:bg-slate-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-cyan-300"
        >
          Cancel invite
        </button>
      )}
    </div>
  </section>
);

export default ArcadeAiInvite;
