import React, { useCallback, useEffect, useState } from "react";
import { Info } from "lucide-react";
import Modal from "./common/Modal";
import {
  BOT_SPEECH_MODEL_ID,
  downloadBotSpeechModel,
  getBotSpeechModelState,
  isBotSpeechEnabled,
  removeBotSpeechModel,
  setBotSpeechEnabled,
  type BotSpeechModelState,
} from "../services/botSpeechModel";
import { track } from "../analytics";

/**
 * Bot speech bubbles settings card: opt-in toggle, model state
 * (none downloaded / downloaded / active, scoped to our one model),
 * download progress while enabling, an info modal explaining the
 * model, and turn-off-and-remove that verifies the cached model is
 * actually gone before showing the zero state.
 */
export default function BotSpeechSettings() {
  const [enabled, setEnabled] = useState(isBotSpeechEnabled());
  const [modelState, setModelState] = useState<BotSpeechModelState | "checking">("checking");
  const [progress, setProgress] = useState<number | null>(null);
  const [progressFile, setProgressFile] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showInfo, setShowInfo] = useState(false);

  const refreshState = useCallback(async () => {
    setModelState(await getBotSpeechModelState());
  }, []);

  useEffect(() => {
    void refreshState();
  }, [refreshState]);

  const onToggle = async (on: boolean) => {
    track("settings_changed", { setting: "bot_speech", enabled: on, surface: "profile_settings" });
    setError(null);
    setEnabled(on);
    setBotSpeechEnabled(on);
    if (!on) return;
    // Enabling starts the download now, with visible progress,
    // instead of silently on the first arcade round.
    setBusy(true);
    setProgress(0);
    try {
      await downloadBotSpeechModel((pct, file) => {
        setProgress(pct);
        if (file) setProgressFile(file);
      });
      await refreshState();
    } catch {
      setError("Model download failed. Bot speech will use fallback lines until it succeeds; toggle off and on to retry.");
    } finally {
      setBusy(false);
      setProgress(null);
      setProgressFile(null);
    }
  };

  const onRemove = async () => {
    setError(null);
    setBusy(true);
    try {
      const removed = await removeBotSpeechModel();
      setEnabled(false);
      await refreshState();
      if (!removed) {
        setError("Could not verify the cached model was deleted. It may still be in this browser's cache.");
      }
    } finally {
      setBusy(false);
    }
  };

  const stateText =
    modelState === "checking"
      ? "Checking for a downloaded model..."
      : modelState === "active"
        ? `Active model: ${BOT_SPEECH_MODEL_ID} (loaded on this device)`
        : modelState === "downloaded"
          ? `Downloaded model: ${BOT_SPEECH_MODEL_ID} (cached on this device)`
          : "No models downloaded.";

  return (
    <section aria-labelledby="bot-speech-heading" className="space-y-3">
      <h2 id="bot-speech-heading" className="text-sm font-black text-slate-300 uppercase tracking-widest">
        Bot Speech
      </h2>
      <div className="flex items-start justify-between gap-4 p-4 bg-slate-950/50 border border-slate-800 rounded-lg">
        <div className="space-y-2">
          <p className="text-sm font-bold text-slate-200 flex items-center gap-2">
            Bot Speech Bubbles
            <button
              type="button"
              aria-label="About the bot speech model"
              onClick={() => setShowInfo(true)}
              className="text-cyan-400 hover:text-cyan-300 focus-visible:outline focus-visible:outline-2 focus-visible:outline-cyan-400 rounded-full"
            >
              <Info size={16} aria-hidden="true" />
            </button>
          </p>
          <p className="text-xs text-slate-400">
            Opt-in. Downloads a small on-device model (transformers.js, WebGPU/WASM,
            roughly 100 MB) only after you turn this on. One bot comments after each
            arcade round. Cached on this device.
          </p>
          <p className="text-xs font-bold text-slate-300" role="status" aria-live="polite">
            {stateText}
          </p>
          {progress !== null && (
            <div className="space-y-1">
              <div
                role="progressbar"
                aria-label="Downloading bot speech model"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={Math.round(progress)}
                className="h-2 w-full max-w-xs overflow-hidden rounded bg-slate-800"
              >
                <div
                  className="h-full bg-cyan-500 transition-all motion-safe:duration-300"
                  style={{ width: `${Math.min(100, Math.max(0, progress))}%` }}
                />
              </div>
              <p className="text-[11px] text-slate-400" role="status">
                Downloading model... {Math.round(progress)}%
                {progressFile ? ` (${progressFile})` : ""}
              </p>
            </div>
          )}
          {error && (
            <p role="alert" className="text-xs font-bold text-rose-400">{error}</p>
          )}
          {modelState !== "none" && modelState !== "checking" && (
            <button
              type="button"
              disabled={busy}
              className="block text-[11px] font-bold text-cyan-400 hover:underline disabled:opacity-50"
              onClick={onRemove}
            >
              Turn off and remove downloaded model
            </button>
          )}
        </div>
        <label className="relative inline-flex items-center cursor-pointer shrink-0">
          <input
            type="checkbox"
            aria-label="Bot speech bubbles"
            className="sr-only peer"
            checked={enabled}
            disabled={busy}
            onChange={(e) => void onToggle(e.target.checked)}
          />
          <span className="w-11 h-6 bg-slate-800 peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-cyan-400 rounded-full peer peer-checked:after:translate-x-full after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-cyan-600"></span>
        </label>
      </div>
      <Modal isOpen={showInfo} onClose={() => setShowInfo(false)} title="About the bot speech model">
        <div className="p-4 space-y-3 text-sm text-slate-300">
          <p>
            Bot speech bubbles are generated on your device by{" "}
            <span className="font-bold text-slate-100">{BOT_SPEECH_MODEL_ID}</span>, a
            small open language model (about 135 million parameters, quantized to
            roughly 100 MB) run with transformers.js on WebGPU when available, or
            WASM otherwise.
          </p>
          <p>
            It downloads only after you turn bot speech on, and the files are cached
            in this browser so later sessions start instantly. Nothing you type is
            sent to a server for this; the model sees only the public board state
            (standings, coins, and what just happened in the round) to write one
            short line for one bot.
          </p>
          <p>
            Turning it off stops the bubbles. "Turn off and remove downloaded
            model" also deletes this model's cached files from this browser; other
            sites' and models' caches are untouched. If the model cannot load,
            bots use short built-in fallback lines instead.
          </p>
        </div>
      </Modal>
    </section>
  );
}
