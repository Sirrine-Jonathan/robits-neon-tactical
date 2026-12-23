import React, { useEffect, useState } from "react";
import { Volume2, VolumeX } from "lucide-react";
import {
  SOUND_SETTINGS_EVENT,
  playEffectSound,
  setSoundMuted,
  setSoundVolume,
  soundMuted,
  soundVolume,
} from "../game/sounds";
import { track } from "../analytics";

/**
 * Sound settings for the profile Settings modal: mute toggle plus a
 * volume slider. Every hazard, special, and move has its own quiet
 * procedural sound during playback; both controls persist per device
 * and take effect immediately.
 */
const SoundSettings: React.FC = () => {
  const [muted, setMuted] = useState<boolean>(() => soundMuted());
  const [volume, setVolume] = useState<number>(() => Math.round(soundVolume() * 100));
  // Stay in sync if mute/volume changes in the arena or another tab.
  useEffect(() => {
    const sync = () => {
      setMuted(soundMuted());
      setVolume(Math.round(soundVolume() * 100));
    };
    window.addEventListener(SOUND_SETTINGS_EVENT, sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener(SOUND_SETTINGS_EVENT, sync);
      window.removeEventListener("storage", sync);
    };
  }, []);

  return (
    <section aria-labelledby="sound-settings-heading" className="space-y-3">
      <h2
        id="sound-settings-heading"
        className="text-sm font-black text-slate-300 uppercase tracking-widest flex items-center gap-2"
      >
        {muted || volume === 0 ? (
          <VolumeX size={14} className="text-cyan-500" aria-hidden="true" />
        ) : (
          <Volume2 size={14} className="text-cyan-500" aria-hidden="true" />
        )}{" "}
        Sound
      </h2>
      <div className="space-y-4 p-4 bg-slate-950/50 border border-slate-800 rounded-lg">
        <div className="flex items-center justify-between gap-4">
          <div className="space-y-1">
            <p className="text-sm font-bold text-slate-200">Mute Sounds</p>
            <p className="text-xs text-slate-400">
              Silence the hazard, special, and move sounds during playback on this device.
            </p>
          </div>
          <label className="relative inline-flex items-center cursor-pointer shrink-0">
            <input
              type="checkbox"
              aria-label="Mute sounds"
              className="sr-only peer"
              checked={muted}
              onChange={(e) => {
                track("settings_changed", { setting: "sound_muted", enabled: e.target.checked, surface: "profile_settings" });
                setMuted(e.target.checked);
                setSoundMuted(e.target.checked);
              }}
            />
            <span className="w-11 h-6 bg-slate-800 peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-cyan-400 rounded-full peer peer-checked:after:translate-x-full after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-cyan-600"></span>
          </label>
        </div>
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-4">
            <label htmlFor="sound-volume" className="text-sm font-bold text-slate-200">
              Sound Volume
            </label>
            <span className="text-xs font-bold text-slate-400" aria-hidden="true">
              {volume}%
            </span>
          </div>
          <input
            id="sound-volume"
            type="range"
            min={0}
            max={100}
            step={5}
            value={volume}
            disabled={muted}
            aria-valuetext={`${volume} percent`}
            onChange={(e) => {
              const next = Number(e.target.value);
              setVolume(next);
              setSoundVolume(next / 100);
            }}
            onBlur={() =>
              track("settings_changed", { setting: "sound_volume", enabled: volume > 0, surface: "profile_settings" })
            }
            className="w-full accent-cyan-500 disabled:opacity-40"
          />
          <p className="text-xs text-slate-400">
            Sounds start quiet. Each hazard, special, and move has its own sound so you can
            follow playback by ear; saved on this device.
          </p>
          <button
            type="button"
            disabled={muted || volume === 0}
            onClick={() => playEffectSound("warp")}
            className="px-3 py-2 min-h-[44px] rounded bg-slate-800 text-xs font-black uppercase tracking-widest text-cyan-300 hover:bg-slate-700 disabled:opacity-40"
          >
            Preview sound
          </button>
        </div>
      </div>
    </section>
  );
};

export default SoundSettings;
